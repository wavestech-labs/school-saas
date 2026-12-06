-- Runtime API role is unprivileged and subject to forced row-level security.
-- The migrator owns application tables, but is not a PostgreSQL superuser.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'saas_migrator') THEN
    CREATE ROLE saas_migrator WITH LOGIN PASSWORD 'migrator_secret_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'saas_app') THEN
    CREATE ROLE saas_app WITH LOGIN PASSWORD 'app_runtime_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

ALTER ROLE saas_migrator WITH LOGIN PASSWORD 'migrator_secret_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
ALTER ROLE saas_app WITH LOGIN PASSWORD 'app_runtime_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

-- Supabase management SQL may create tables as postgres; keep those future
-- tables private from the Data API roles too.
DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I',
        role_name
      );
    END IF;
  END LOOP;
END
$$;

-- A non-superuser CREATEROLE creator receives ADMIN but SET FALSE by default.
-- Add a temporary SET path so it can transfer application object ownership below.
GRANT saas_migrator TO postgres WITH SET TRUE GRANTED BY postgres;

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO saas_migrator, saas_app', current_database());
END
$$;

GRANT USAGE, CREATE ON SCHEMA public TO saas_migrator;
-- Keep the platform-owned public schema; grant the migrator only what it needs
-- inside that schema instead of transferring schema ownership.

-- Transfer existing application tables, sequences, and custom types to the restricted migrator.
DO $$
DECLARE
  object_record record;
BEGIN
  FOR object_record IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I OWNER TO saas_migrator', object_record.tablename);
  END LOOP;
  FOR object_record IN SELECT sequencename FROM pg_sequences WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER SEQUENCE public.%I OWNER TO saas_migrator', object_record.sequencename);
  END LOOP;
  FOR object_record IN
    SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typtype IN ('d', 'e')
  LOOP
    EXECUTE format('ALTER TYPE public.%I OWNER TO saas_migrator', object_record.typname);
  END LOOP;
END
$$;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO saas_migrator;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO saas_migrator;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO saas_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO saas_app;
-- Set future table/sequence permissions while explicitly acting as the owner.
SET ROLE saas_migrator;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO saas_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO saas_app;

-- Future Prisma tables must remain server-only in Supabase deployments.
DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I',
        role_name
      );
    END IF;
  END LOOP;
END
$$;
RESET ROLE;

-- Remove the temporary ability to SET ROLE after default privileges are set.
REVOKE saas_migrator FROM postgres GRANTED BY postgres;
