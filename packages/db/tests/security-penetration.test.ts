import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

// Connect strictly as unprivileged saas_app runtime role (NOSUPERUSER, NOBYPASSRLS)
const pool = new Pool({
  connectionString: 'postgresql://saas_app:app_runtime_password@localhost:5432/school_saas',
});

const ALL_TENANT_TABLES = [
  'academic_years',
  'students',
  'student_guardians',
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
];

test('Deep Security Penetration 1: Database-Level RLS Attack Vectors (saas_app role)', async (t) => {
  const client = await pool.connect();

  t.after(() => {
    client.release();
  });

  // Get School A and School B IDs
  const schoolRes = await client.query('SELECT id, code FROM schools ORDER BY code');
  assert.ok(schoolRes.rows.length >= 2, 'Must have at least 2 schools seeded');
  const schoolA = schoolRes.rows.find((r) => r.code === 'school-a')!;
  const schoolB = schoolRes.rows.find((r) => r.code === 'school-b')!;

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 1: Blind Unauthenticated Extraction on All Tenant Tables
  // ---------------------------------------------------------------------------
  await t.test('1. Blind Query: 0 rows returned from all 13 tenant tables when tenant context is unset', async () => {
    for (const table of ALL_TENANT_TABLES) {
      const res = await client.query(`SELECT count(*) AS total FROM ${table}`);
      assert.equal(
        parseInt(res.rows[0].total, 10),
        0,
        `Table ${table} leaked data without tenant context!`
      );
    }
  });

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 2: Cross-Tenant Data Sniffing
  // ---------------------------------------------------------------------------
  await t.test('2. Cross-Tenant SELECT: School A context cannot sniff School B students or marks', async () => {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);

    // Attempt to query school B data while inside school A context
    const res = await client.query('SELECT * FROM students WHERE school_id = $1', [schoolB.id]);
    assert.equal(res.rows.length, 0, 'RLS failed to block cross-tenant SELECT');

    const marksRes = await client.query('SELECT * FROM student_marks WHERE school_id = $1', [schoolB.id]);
    assert.equal(marksRes.rows.length, 0, 'RLS failed to block cross-tenant student marks query');

    await client.query('COMMIT');
  });

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 3: Cross-Tenant Data Injection (Tainted Write)
  // ---------------------------------------------------------------------------
  await t.test('3. Cross-Tenant INSERT: School A context blocked from injecting rows for School B', async () => {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);

    let threwError = false;
    try {
      await client.query(
        `INSERT INTO students (id, school_id, admission_no, full_name, class_section, status, created_at)
         VALUES (gen_random_uuid(), $1, 'HACK-001', 'Injected Student', '10-A', 'ACTIVE', NOW())`,
        [schoolB.id] // Injecting for School B while authenticated as School A!
      );
    } catch (err: any) {
      threwError = true;
      // PostgreSQL error 42501: new row violates row-level security policy
      assert.ok(
        err.message.includes('violates row-level security policy') || err.code === '42501',
        `Unexpected error: ${err.message}`
      );
    }

    assert.equal(threwError, true, 'RLS WITH CHECK policy failed to reject cross-tenant INSERT');
    await client.query('ROLLBACK');
  });

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 4: Cross-Tenant Tampering (Blind UPDATE)
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 5: Cross-Tenant Sabotage (Blind DELETE)
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 6: SQL Injection & Malformed Context Fuzzing
  // ---------------------------------------------------------------------------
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
        assert.equal(
          parseInt(res.rows[0].total, 10),
          0,
          `Fuzz payload "${payload}" leaked rows!`
        );
      } catch (err: any) {
        // Failing closed via invalid UUID cast error (code 22P02) is also secure and expected
        assert.ok(
          err.code === '22P02' || err.message.includes('invalid input syntax for type uuid'),
          `Unexpected error on payload "${payload}": ${err.message}`
        );
      } finally {
        await client.query('ROLLBACK');
      }
    }
  });

  // ---------------------------------------------------------------------------
  // ATTACK VECTOR 7: Transaction State Leakage across Pooled Connections
  // ---------------------------------------------------------------------------
  await t.test('7. Connection Pool State Hygiene: set_config is strictly transaction-local', async () => {
    // 7.1 Set context inside a transaction and query
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_school_id', $1, true)", [schoolA.id]);
    const insideRes = await client.query('SELECT count(*) AS total FROM students');
    assert.ok(parseInt(insideRes.rows[0].total, 10) > 0, 'School A should have students inside transaction');
    await client.query('COMMIT');

    // 7.2 Run next query on the EXACT SAME client outside transaction -> must revert to 0 rows
    const outsideRes = await client.query('SELECT count(*) AS total FROM students');
    assert.equal(
      parseInt(outsideRes.rows[0].total, 10),
      0,
      'Tenant context leaked out of transaction scope across pooled connection!'
    );
  });
});
