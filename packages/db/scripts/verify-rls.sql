-- Mandatory CI RLS and public API access check: fail if this returns any row.
WITH expected_tables(table_name) AS (
  VALUES
    ('schools'), ('users'), ('school_memberships'), ('academic_years'),
    ('school_classes'), ('class_sections'), ('class_subjects'), ('students'),
    ('guardians'), ('student_guardians'), ('attendance_records'), ('fee_invoices'),
    ('audit_logs'), ('exam_terms'), ('subjects'), ('exam_assessments'),
    ('student_marks'), ('transfer_certificates'), ('fee_heads'),
    ('fee_invoice_items'), ('fee_structures'), ('fee_payments'),
    ('school_campuses'), ('student_enrollments'), ('student_promotions'),
    ('roles'), ('permissions'), ('role_permissions'), ('user_roles'), ('notifications')
),
core_tables(table_name) AS (
  VALUES ('schools'), ('users'), ('school_memberships'), ('permissions'), ('role_permissions')
),
application_tables AS (
  SELECT e.table_name, c.oid, c.relrowsecurity, c.relforcerowsecurity
  FROM expected_tables e
  LEFT JOIN pg_namespace n ON n.nspname = 'public'
  LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = e.table_name AND c.relkind = 'r'
)
SELECT 'missing_or_unprotected_table:' || table_name AS unprotected_table
FROM application_tables
WHERE oid IS NULL OR relrowsecurity IS NOT TRUE OR relforcerowsecurity IS NOT TRUE

UNION ALL

SELECT 'missing_backend_policy:' || core.table_name AS unprotected_table
FROM core_tables core
WHERE NOT EXISTS (
  SELECT 1 FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND p.tablename = core.table_name
    AND p.policyname = 'saas_app_backend_access'
    AND 'saas_app' = ANY(p.roles)
)

UNION ALL

SELECT 'direct_supabase_api_grant:' || grantee || ':' || table_name || ':' || privilege_type AS unprotected_table
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated', 'service_role')

UNION ALL

SELECT 'unprotected_tenant_table:' || c.relname AS unprotected_table
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN information_schema.columns col
  ON col.table_name = c.relname AND col.table_schema = n.nspname
WHERE n.nspname = 'public'
  AND col.column_name = 'school_id'
  AND c.relname NOT IN ('school_memberships')
  AND (c.relrowsecurity IS NOT TRUE OR c.relforcerowsecurity IS NOT TRUE)

UNION ALL

-- Fail if a tenant policy re-evaluates the stable request context per row.
-- The scalar subquery lets PostgreSQL cache this lookup once per statement.
SELECT 'unoptimized_tenant_rls_policy:' || t.table_name AS unprotected_table
FROM expected_tables t
WHERE NOT EXISTS (
  SELECT 1 FROM core_tables core WHERE core.table_name = t.table_name
)
  AND NOT EXISTS (
  SELECT 1
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND p.tablename = t.table_name
    AND p.policyname = 'tenant_isolation_policy'
    AND lower(coalesce(p.qual, '')) LIKE '%select%current_setting%'
    AND lower(coalesce(p.with_check, '')) LIKE '%select%current_setting%'
);
