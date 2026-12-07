-- Keep only the stable request-setting lookup inside the scalar subquery. This
-- form matches Supabase's documented initPlan recommendation directly.
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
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
    'notifications'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON public.%I
       FOR ALL
       USING (school_id = NULLIF((SELECT current_setting(''app.current_school_id'', true)), '''')::uuid)
       WITH CHECK (school_id = NULLIF((SELECT current_setting(''app.current_school_id'', true)), '''')::uuid)',
      tbl
    );
  END LOOP;
END
$$;
