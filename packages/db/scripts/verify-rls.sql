-- Mandatory CI RLS Check: Fail the build if this query returns any row
SELECT c.relname AS unprotected_table
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN information_schema.columns col
  ON col.table_name = c.relname AND col.table_schema = n.nspname
WHERE n.nspname = 'public'
  AND col.column_name = 'school_id'
  AND c.relname NOT IN ('school_memberships')
  AND (c.relrowsecurity = false OR c.relforcerowsecurity = false);
