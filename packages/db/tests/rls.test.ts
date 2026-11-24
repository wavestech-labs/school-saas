import test from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { withTenantContext } from '../src/tenant.js';

// Connection URL for runtime application role (saas_app with NOBYPASSRLS)
const appDatabaseUrl =
  process.env.APP_DATABASE_URL ||
  'postgresql://saas_app:app_runtime_password@localhost:5432/school_saas?schema=public';

const appPrisma = new PrismaClient({
  datasources: {
    db: {
      url: appDatabaseUrl,
    },
  },
});

test('PostgreSQL RLS Multi-Tenant Isolation Tests', async (t) => {
  // Fetch schools using global access or known IDs
  const schoolA = await appPrisma.school.findUnique({
    where: { code: 'school-a' },
  });
  const schoolB = await appPrisma.school.findUnique({
    where: { code: 'school-b' },
  });

  assert.ok(schoolA, 'School A must exist');
  assert.ok(schoolB, 'School B must exist');

  await t.test('1. Unset tenant context returns 0 rows (fail-closed)', async () => {
    // Direct raw query through saas_app without setting app.current_school_id
    const students = await appPrisma.$queryRaw<Array<{ id: string; school_id: string }>>`
      SELECT id, school_id FROM students;
    `;
    assert.equal(
      students.length,
      0,
      `Expected 0 students when tenant context is unset, got ${students.length}`
    );

    const invoices = await appPrisma.$queryRaw<Array<{ id: string; school_id: string }>>`
      SELECT id, school_id FROM fee_invoices;
    `;
    assert.equal(
      invoices.length,
      0,
      `Expected 0 fee invoices when tenant context is unset, got ${invoices.length}`
    );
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

        // Query specifically for School B records while in School A context
        const leakedSchoolB = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM students WHERE school_id = ${schoolB.id}::uuid;
        `;
        assert.equal(
          leakedSchoolB.length,
          0,
          `RLS breach! School A context returned ${leakedSchoolB.length} School B students`
        );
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
        assert.equal(
          leakedSchoolA.length,
          0,
          `RLS breach! School B context returned ${leakedSchoolA.length} School A students`
        );
      },
      appPrisma
    );
  });

  await t.test('4. Cross-tenant INSERT is blocked by RLS WITH CHECK policy', async () => {
    await withTenantContext(
      schoolA.id,
      async (tx) => {
        // Attempt to insert a student under schoolB while session context is schoolA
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

  t.after(async () => {
    await appPrisma.$disconnect();
  });
});
