-- -------------------------------------------------------------
-- Row Level Security (RLS) Configuration
-- Mandatory FAIL-CLOSED Isolation for all tenant-scoped tables
-- -------------------------------------------------------------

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
    -- Enable and FORCE Row-Level Security
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);

    -- Drop existing policy if any
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);

    -- Create tenant isolation policy
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I
       FOR ALL
       USING (school_id = (SELECT NULLIF(current_setting(''app.current_school_id'', true), '''')::uuid))
       WITH CHECK (school_id = (SELECT NULLIF(current_setting(''app.current_school_id'', true), '''')::uuid));',
      tbl
    );
  END LOOP;
END
$$;

-- Core authentication and platform tables do not have a school_id column.
-- Keep them available only to the trusted API role, never to Supabase's direct
-- anon/authenticated/service_role Data API roles.
DO $$
DECLARE
  tbl text;
  role_name text;
  core_tables text[] := ARRAY[
    'schools',
    'users',
    'school_memberships',
    'permissions',
    'role_permissions'
  ];
BEGIN
  FOREACH tbl IN ARRAY core_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS production_no_direct_client_access ON %I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS saas_app_backend_access ON %I', tbl);

    IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'saas_app') THEN
      EXECUTE format(
        'CREATE POLICY saas_app_backend_access ON %I FOR ALL TO saas_app USING (true) WITH CHECK (true)',
        tbl
      );
    END IF;

    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM %I', tbl, role_name);
        EXECUTE format('DROP POLICY IF EXISTS deny_direct_%s_access ON %I', role_name, tbl);
        EXECUTE format(
          'CREATE POLICY deny_direct_%s_access ON %I FOR ALL TO %I USING (false) WITH CHECK (false)',
          role_name,
          tbl,
          role_name
        );
      END IF;
    END LOOP;

    IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM service_role', tbl);
    END IF;
  END LOOP;

  -- All application tables are reached through the private API using saas_app.
  -- Revoke Supabase Data API grants on tenant tables as well; their RLS is an
  -- additional fail-closed layer, not a reason to expose direct table access.
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM %I', role_name);

      -- Also protect tables created later by this setup user. Prisma production
      -- migrations use saas_migrator, whose defaults are configured separately.
      IF current_user IN ('postgres', 'saas_migrator') THEN
        EXECUTE format(
          'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I',
          role_name
        );
      END IF;
    END IF;
  END LOOP;
END
$$;

-- Enforce append-only immutability on audit_logs for runtime app role
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'saas_app') THEN
    REVOKE UPDATE, DELETE ON audit_logs FROM saas_app;
  END IF;
END
$$;
