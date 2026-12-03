import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const migratorUrl =
  process.env.MIGRATOR_DATABASE_URL ||
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgrespassword@localhost:5432/school_saas?schema=public';

async function main() {
  const pool = new Pool({ connectionString: migratorUrl });
  const client = await pool.connect();

  try {
    console.log('Applying setup-rls.sql...');
    const rlsSql = fs.readFileSync(path.resolve(process.cwd(), 'scripts/setup-rls.sql'), 'utf-8');
    await client.query(rlsSql);
    console.log('✓ setup-rls.sql applied (25 tenant tables protected + audit_logs append-only).');

    console.log('Applying setup-constraints.sql...');
    const constraintsSql = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/setup-constraints.sql'),
      'utf-8'
    );
    await client.query(constraintsSql);
    console.log('✓ setup-constraints.sql applied (CHECK constraints + single current academic year index).');

    // Verify all 25 tenant tables have relrowsecurity = true and relforcerowsecurity = true
    const verifyRes = await client.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind = 'r'
        AND c.relname IN (
          'academic_years', 'school_campuses', 'school_classes', 'class_sections', 'class_subjects',
          'students', 'guardians', 'student_guardians', 'student_enrollments', 'student_promotions',
          'attendance_records', 'fee_invoices', 'audit_logs', 'exam_terms', 'subjects',
          'exam_assessments', 'student_marks', 'transfer_certificates', 'fee_heads',
          'fee_invoice_items', 'fee_structures', 'fee_payments', 'roles', 'user_roles', 'notifications'
        )
      ORDER BY c.relname;
    `);

    console.log(`\nVerified RLS flags on ${verifyRes.rows.length} tenant tables:`);
    for (const row of verifyRes.rows) {
      if (!row.relrowsecurity || !row.relforcerowsecurity) {
        throw new Error(`RLS NOT FORCED on ${row.relname}`);
      }
      console.log(`  ✓ ${row.relname}: RLS=${row.relrowsecurity}, FORCE=${row.relforcerowsecurity}`);
    }
    if (verifyRes.rows.length !== 25) {
      throw new Error(`Expected 25 tenant tables, found ${verifyRes.rows.length}`);
    }
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('❌ P0 Hardening failed:', err);
  process.exit(1);
});
