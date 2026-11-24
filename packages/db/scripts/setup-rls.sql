-- -------------------------------------------------------------
-- Row Level Security (RLS) Configuration
-- Mandatory FAIL-CLOSED Isolation for Tenant-Scoped Tables
-- -------------------------------------------------------------

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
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
    'fee_invoice_items'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    -- Enable and FORCE Row-Level Security
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);

    -- Drop existing policy if any
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);

    -- Create tenant isolation policy
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I
       FOR ALL
       USING (school_id = NULLIF(current_setting(''app.current_school_id'', true), '''')::uuid)
       WITH CHECK (school_id = NULLIF(current_setting(''app.current_school_id'', true), '''')::uuid);',
      tbl
    );
  END LOOP;
END
$$;
