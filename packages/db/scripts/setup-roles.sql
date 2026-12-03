-- Runtime API role is unprivileged and subject to forced row-level security.
-- The migrator owns the application schema, but is not a PostgreSQL superuser.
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

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO saas_migrator, saas_app', current_database());
END
$$;

GRANT USAGE, CREATE ON SCHEMA public TO saas_migrator;
ALTER SCHEMA public OWNER TO saas_migrator;

-- Transfer an existing development schema to the restricted migration role.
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
ALTER DEFAULT PRIVILEGES FOR ROLE saas_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO saas_app;
ALTER DEFAULT PRIVILEGES FOR ROLE saas_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO saas_app;
