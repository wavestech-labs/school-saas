import test from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import dotenv from 'dotenv';
import { withTenantContext } from '../src/tenant.js';

dotenv.config();

// Connection URL for runtime application role (saas_app with NOBYPASSRLS)
const appDatabaseUrl =
  process.env.APP_DATABASE_URL ||
  'postgresql://saas_app:app_runtime_password@localhost:5432/school_saas?schema=public';

const migratorUrl =
  process.env.SEED_DATABASE_URL ||
  process.env.MIGRATOR_DATABASE_URL ||
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgrespassword@localhost:5432/school_saas?schema=public';

const appPool = new Pool({ connectionString: appDatabaseUrl, max: 2 });
const appPrisma = new PrismaClient({ adapter: new PrismaPg(appPool) });

test('PostgreSQL RLS Multi-Tenant Isolation Tests', async (t) => {
  const migratorPool = new Pool({ connectionString: migratorUrl });
  t.after(async () => {
    await appPrisma.$disconnect();
    await appPool.end();
    await migratorPool.end();
  });

  // Ensure 2 isolated test schools + 1 student each exist for RLS verification
  const ensureSchoolWithStudent = async (code: string, name: string, admNo: string) => {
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
    return { id: schoolId, code };
  };

  const schoolA = await ensureSchoolWithStudent('rls-test-a', 'RLS Test School A', 'RLS-A-001');
  const schoolB = await ensureSchoolWithStudent('rls-test-b', 'RLS Test School B', 'RLS-B-001');

  await t.test('1. Unset tenant context returns 0 rows (fail-closed)', async () => {
    const students = await appPrisma.$queryRaw<Array<{ id: string; school_id: string }>>`
      SELECT id, school_id FROM students;
    `;
    assert.equal(students.length, 0, `Expected 0 students when tenant context is unset, got ${students.length}`);

    const invoices = await appPrisma.$queryRaw<Array<{ id: string; school_id: string }>>`
      SELECT id, school_id FROM fee_invoices;
    `;
    assert.equal(invoices.length, 0, `Expected 0 fee invoices when tenant context is unset, got ${invoices.length}`);

    const payments = await appPrisma.$queryRaw<Array<{ id: string; school_id: string }>>`
      SELECT id, school_id FROM fee_payments;
    `;
    assert.equal(payments.length, 0, `Expected 0 fee payments when tenant context is unset, got ${payments.length}`);
  });

  await t.test('2. School A context returns ONLY School A data (zero leakage from School B)', async () => {
    await withTenantContext(
      schoolA.id,
      async (tx) => {
        const students = await tx.$queryRaw<Array<{ id: string; school_id: string }>>`
          SELECT id, school_id FROM students;
        `;
        assert.ok(students.length > 0, 'School A should have students');
        for (const s of students) {
          assert.equal(s.school_id, schoolA.id, `Row belongs to ${s.school_id}, expected ${schoolA.id}`);
        }

        const leakedSchoolB = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM students WHERE school_id = ${schoolB.id}::uuid;
        `;
        assert.equal(leakedSchoolB.length, 0, `RLS breach! School A context returned ${leakedSchoolB.length} School B students`);
      },
      appPrisma
    );
  });

  await t.test('3. School B context returns ONLY School B data (zero leakage from School A)', async () => {
    await withTenantContext(
      schoolB.id,
      async (tx) => {
        const students = await tx.$queryRaw<Array<{ id: string; school_id: string }>>`
          SELECT id, school_id FROM students;
        `;
        assert.ok(students.length > 0, 'School B should have students');
        for (const s of students) {
          assert.equal(s.school_id, schoolB.id, `Row belongs to ${s.school_id}, expected ${schoolB.id}`);
        }

        const leakedSchoolA = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM students WHERE school_id = ${schoolA.id}::uuid;
        `;
        assert.equal(leakedSchoolA.length, 0, `RLS breach! School B context returned ${leakedSchoolA.length} School A students`);
      },
      appPrisma
    );
  });

  await t.test('4. Cross-tenant INSERT is blocked by RLS WITH CHECK policy', async () => {
    await withTenantContext(
      schoolA.id,
      async (tx) => {
        await assert.rejects(
          async () => {
            await tx.$executeRaw`
              INSERT INTO students (id, school_id, admission_no, full_name, class_section, status, created_at)
              VALUES (gen_random_uuid(), ${schoolB.id}::uuid, 'MALICIOUS_01', 'Malicious Student', '10-A', 'ACTIVE', NOW());
            `;
          },
          /violates row-level security policy/,
          'Inserting with a mismatched school_id must trigger RLS check violation'
        );
      },
      appPrisma
    );
  });
});
