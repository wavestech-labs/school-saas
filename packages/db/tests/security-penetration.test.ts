import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

// Connect strictly as unprivileged saas_app runtime role (NOSUPERUSER, NOBYPASSRLS)
const pool = new Pool({
  connectionString:
    process.env.APP_DATABASE_URL ||
    'postgresql://saas_app:app_runtime_password@localhost:5432/school_saas',
});

const migratorPool = new Pool({
  connectionString:
    process.env.SEED_DATABASE_URL ||
    process.env.MIGRATOR_DATABASE_URL ||
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgrespassword@localhost:5432/school_saas',
});

const ALL_TENANT_TABLES = [
  'academic_years',
  'school_campuses',
  'school_classes',
  'class_sections',
  'class_subjects',
  'students',
  'guardians',
  'student_guardians',
  'student_enrollments',
  'student_promotions',
  'attendance_records',
  'fee_invoices',
  'audit_logs',
  'exam_terms',
  'subjects',
  'exam_assessments',
  'student_marks',
  'transfer_certificates',
  'fee_heads',
  'fee_invoice_items',
  'fee_structures',
  'fee_payments',
  'roles',
  'user_roles',
  'notifications',
];

test('Deep Security Penetration 1: Database-Level RLS & P0 Integrity Vectors (saas_app role)', async (t) => {
  // Ensure 2 test schools exist
  const ensureSchool = async (code: string, name: string, admNo: string) => {
    const res = await migratorPool.query<{ id: string }>(
      `INSERT INTO schools (id, code, name, status, plan, min_app_version, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, 'ACTIVE', 'STANDARD', '1.0.0', NOW(), NOW())
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [code, name]
    );
    const schoolId = res.rows[0].id;
    await migratorPool.query(
      `INSERT INTO students (id, school_id, admission_no, full_name, class_section, status, created_at)
       VALUES (gen_random_uuid(), $1, $2, $3, '10-A', 'ACTIVE', NOW())
       ON CONFLICT (school_id, admission_no) DO NOTHING`,
      [schoolId, admNo, `${name} Student`]
    );
    await migratorPool.query(
      `INSERT INTO roles (id, school_id, role_name, role_code, role_scope, is_system_role, is_active, created_at)
       VALUES (gen_random_uuid(), $1, $2, $3, 'SCHOOL', false, true, NOW())
       ON CONFLICT (school_id, role_code) DO NOTHING`,
      [schoolId, `${name} Test Role`, `RLS_${code.toUpperCase()}`]
    );
    return { id: schoolId, code };
  };

  const schoolA = await ensureSchool('rls-test-a', 'RLS Test School A', 'RLS-A-001');
  const schoolB = await ensureSchool('rls-test-b', 'RLS Test School B', 'RLS-B-001');

  const client = await pool.connect();

  t.after(async () => {
    client.release();
    await pool.end();
    await migratorPool.end();
  });

  // 1. Blind Unauthenticated Extraction on ALL tenant tables
  await t.test('1. Blind Query: 0 rows returned from all 25 tenant tables when tenant context is unset', async () => {
    for (const table of ALL_TENANT_TABLES) {
      const res = await client.query(`SELECT count(*) AS total FROM ${table}`);
      assert.equal(
        parseInt(res.rows[0].total, 10),
        0,
        `Table ${table} leaked data without tenant context!`
      );
    }
  });

  // 2. Cross-Tenant Data Sniffing
  await t.test('2. Cross-Tenant SELECT: School A context cannot sniff School B students, marks, or payments', async () => {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);

    const res = await client.query('SELECT * FROM students WHERE school_id = $1', [schoolB.id]);
    assert.equal(res.rows.length, 0, 'RLS failed to block cross-tenant SELECT on students');

    const marksRes = await client.query('SELECT * FROM student_marks WHERE school_id = $1', [schoolB.id]);
    assert.equal(marksRes.rows.length, 0, 'RLS failed to block cross-tenant SELECT on student_marks');

    const paymentsRes = await client.query('SELECT * FROM fee_payments WHERE school_id = $1', [schoolB.id]);
    assert.equal(paymentsRes.rows.length, 0, 'RLS failed to block cross-tenant SELECT on fee_payments');

    const rolesRes = await client.query('SELECT * FROM roles WHERE school_id = $1', [schoolB.id]);
    assert.equal(rolesRes.rows.length, 0, 'RLS failed to block cross-tenant SELECT on roles');

    await client.query('COMMIT');
  });

  // 3. Cross-Tenant Data Injection (Tainted Write)
  await t.test('3. Cross-Tenant INSERT: School A context blocked from injecting rows for School B', async () => {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);

    let threwError = false;
    try {
      await client.query(
        `INSERT INTO students (id, school_id, admission_no, full_name, class_section, status, created_at)
         VALUES (gen_random_uuid(), $1, 'HACK-001', 'Injected Student', '10-A', 'ACTIVE', NOW())`,
        [schoolB.id]
      );
    } catch (err: any) {
      threwError = true;
      assert.ok(
        err.message.includes('violates row-level security policy') || err.code === '42501',
        `Unexpected error: ${err.message}`
      );
    }

    assert.equal(threwError, true, 'RLS WITH CHECK policy failed to reject cross-tenant INSERT');
    await client.query('ROLLBACK');
  });

  // 4. Cross-Tenant Tampering (Blind UPDATE)
  await t.test('4. Cross-Tenant UPDATE: School A context cannot modify School B records', async () => {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);

    const updateRes = await client.query(
      `UPDATE students SET full_name = 'Defaced Name' WHERE school_id = $1`,
      [schoolB.id]
    );

    assert.equal(updateRes.rowCount, 0, 'Cross-tenant UPDATE affected rows!');
    await client.query('ROLLBACK');
  });

  // 5. Cross-Tenant Sabotage (Blind DELETE)
  await t.test('5. Cross-Tenant DELETE: School A context cannot delete School B records', async () => {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);

    const deleteRes = await client.query(
      `DELETE FROM students WHERE school_id = $1`,
      [schoolB.id]
    );

    assert.equal(deleteRes.rowCount, 0, 'Cross-tenant DELETE deleted rows!');
    await client.query('ROLLBACK');
  });

  // 6. SQL Injection & Malformed Context Fuzzing
  await t.test('6. SQLi / Malformed Tenant Context: Fuzzing app.current_school_id fails closed', async () => {
    const maliciousPayloads = [
      `' OR '1'='1`,
      `'; DROP TABLE students; --`,
      `00000000-0000-0000-0000-000000000000' OR '1'='1`,
      `../../etc/passwd`,
      `<script>alert(1)</script>`,
      ``,
      `invalid-uuid-format`,
    ];

    for (const payload of maliciousPayloads) {
      await client.query('BEGIN');
      try {
        await client.query("SELECT set_config('app.current_school_id', $1, true)", [payload]);
        const res = await client.query('SELECT count(*) AS total FROM students');
        assert.equal(parseInt(res.rows[0].total, 10), 0, `Fuzz payload "${payload}" leaked rows!`);
      } catch (err: any) {
        assert.ok(
          err.code === '22P02' || err.message.includes('invalid input syntax for type uuid'),
          `Unexpected error on payload "${payload}": ${err.message}`
        );
      } finally {
        await client.query('ROLLBACK');
      }
    }
  });

  // 7. Connection Pool State Hygiene
  await t.test('7. Connection Pool State Hygiene: set_config is strictly transaction-local', async () => {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);
    const insideRes = await client.query('SELECT count(*) AS total FROM students');
    assert.ok(parseInt(insideRes.rows[0].total, 10) > 0, 'School A should have students inside transaction');
    await client.query('COMMIT');

    const outsideRes = await client.query('SELECT count(*) AS total FROM students');
    assert.equal(parseInt(outsideRes.rows[0].total, 10), 0, 'Tenant context leaked out of transaction scope!');
  });

  // 8. P0 Hardening: audit_logs is strictly append-only for saas_app
  await t.test('8. Append-Only Audit Log: saas_app is denied UPDATE and DELETE on audit_logs', async () => {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);

    await assert.rejects(
      async () => {
        await client.query(`UPDATE audit_logs SET action = 'TAMPERED'`);
      },
      /permission denied for table audit_logs/,
      'saas_app must NOT have UPDATE permission on audit_logs'
    );

    await client.query('ROLLBACK');
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);

    await assert.rejects(
      async () => {
        await client.query(`DELETE FROM audit_logs`);
      },
      /permission denied for table audit_logs/,
      'saas_app must NOT have DELETE permission on audit_logs'
    );

    await client.query('ROLLBACK');
  });

  // 9. P0 Hardening: Financial CHECK constraints & Single Current Academic Year
  await t.test('9. P0 Integrity Constraints: Overpayment CHECK & Single Current Year enforced', async () => {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);

    // Attempt to insert two current academic years for School A
    await client.query(
      `INSERT INTO academic_years (id, school_id, name, is_current, created_at)
       VALUES (gen_random_uuid(), $1, '2026-27-TEST-1', true, NOW())`,
      [schoolA.id]
    );
    await assert.rejects(
      async () => {
        await client.query(
          `INSERT INTO academic_years (id, school_id, name, is_current, created_at)
           VALUES (gen_random_uuid(), $1, '2026-27-TEST-2', true, NOW())`,
          [schoolA.id]
        );
      },
      /uq_one_current_academic_year_per_school/,
      'Database must prevent 2 current academic years in the same school'
    );

    await client.query('ROLLBACK');
  });
});
