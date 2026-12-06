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
    console.log('✓ setup-rls.sql applied (tenant isolation, core-table access, and direct API access rules).');

    console.log('Applying setup-constraints.sql...');
    const constraintsSql = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/setup-constraints.sql'),
      'utf-8'
    );
    await client.query(constraintsSql);
    console.log('✓ setup-constraints.sql applied (CHECK constraints + single current academic year index).');

    // Verify every application table has RLS enabled and forced.
    const verifyRes = await client.query<{
      table_name: string;
      relrowsecurity: boolean | null;
      relforcerowsecurity: boolean | null;
    }>(`
      WITH expected(table_name) AS (
        VALUES
          ('schools'), ('users'), ('school_memberships'), ('academic_years'),
          ('school_classes'), ('class_sections'), ('class_subjects'), ('students'),
          ('guardians'), ('student_guardians'), ('attendance_records'), ('fee_invoices'),
          ('audit_logs'), ('exam_terms'), ('subjects'), ('exam_assessments'),
          ('student_marks'), ('transfer_certificates'), ('fee_heads'),
          ('fee_invoice_items'), ('fee_structures'), ('fee_payments'),
          ('school_campuses'), ('student_enrollments'), ('student_promotions'),
          ('roles'), ('permissions'), ('role_permissions'), ('user_roles'), ('notifications')
      )
      SELECT expected.table_name, c.relrowsecurity, c.relforcerowsecurity
      FROM expected
      LEFT JOIN pg_namespace n ON n.nspname = 'public'
      LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = expected.table_name AND c.relkind = 'r'
      ORDER BY expected.table_name;
    `);

    console.log(`\nVerified RLS flags on ${verifyRes.rows.length} application tables:`);
    for (const row of verifyRes.rows) {
      if (!row.relrowsecurity || !row.relforcerowsecurity) {
        throw new Error(`RLS NOT FORCED on ${row.table_name}`);
      }
      console.log(`  ✓ ${row.table_name}: RLS=${row.relrowsecurity}, FORCE=${row.relforcerowsecurity}`);
    }
    if (verifyRes.rows.length !== 30) {
      throw new Error(`Expected 30 application tables, found ${verifyRes.rows.length}`);
    }

    const publicApiGrants = await client.query<{ grantee: string; table_name: string; privilege_type: string }>(`
      SELECT grantee, table_name, privilege_type
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public'
        AND grantee IN ('anon', 'authenticated', 'service_role');
    `);
    if (publicApiGrants.rowCount) {
      throw new Error(`Found ${publicApiGrants.rowCount} direct Supabase API table grants.`);
    }

    const corePolicies = await client.query<{ count: number }>(`
      SELECT count(DISTINCT tablename)::int AS count
      FROM pg_policies
      WHERE schemaname = 'public'
        AND policyname = 'saas_app_backend_access'
        AND 'saas_app' = ANY(roles)
        AND tablename IN ('schools', 'users', 'school_memberships', 'permissions', 'role_permissions');
    `);
    if (corePolicies.rows[0]?.count !== 5) {
      throw new Error(`Expected 5 trusted API policies on core tables, found ${corePolicies.rows[0]?.count ?? 0}`);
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
