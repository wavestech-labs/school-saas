-- -------------------------------------------------------------
-- Dual Role Configuration
-- saas_migrator: DDL operations and migrations
-- saas_app: Runtime API role with NOBYPASSRLS
-- -------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'saas_migrator') THEN
    CREATE ROLE saas_migrator WITH LOGIN PASSWORD 'migrator_secret_password' SUPERUSER;
  END IF;

  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'saas_app') THEN
    CREATE ROLE saas_app WITH LOGIN PASSWORD 'app_runtime_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO saas_app;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO saas_migrator;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO saas_migrator;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO saas_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO saas_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO saas_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO saas_app;
