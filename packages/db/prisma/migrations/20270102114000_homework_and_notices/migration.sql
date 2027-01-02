CREATE TABLE IF NOT EXISTS "homework_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "school_id" UUID NOT NULL,
    "class_name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "assigned_date" DATE NOT NULL,
    "due_date" DATE,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "homework_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "homework_items_school_id_assigned_date_idx" ON "homework_items"("school_id", "assigned_date");

ALTER TABLE "homework_items"
ADD CONSTRAINT "homework_items_school_id_fkey"
FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "homework_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "homework_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY "homework_items_tenant_isolation" ON "homework_items"
    FOR ALL TO saas_app
    USING (school_id = current_setting('app.current_school_id', true)::uuid)
    WITH CHECK (school_id = current_setting('app.current_school_id', true)::uuid);

CREATE TABLE IF NOT EXISTS "school_notices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "school_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience" TEXT NOT NULL DEFAULT 'ALL',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "published_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_notices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "school_notices_audience_check" CHECK ("audience" IN ('ALL', 'PARENTS', 'STAFF')),
    CONSTRAINT "school_notices_priority_check" CHECK ("priority" IN ('HIGH', 'NORMAL', 'LOW'))
);

CREATE INDEX IF NOT EXISTS "school_notices_school_id_published_at_idx" ON "school_notices"("school_id", "published_at");

ALTER TABLE "school_notices"
ADD CONSTRAINT "school_notices_school_id_fkey"
FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "school_notices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "school_notices" FORCE ROW LEVEL SECURITY;
CREATE POLICY "school_notices_tenant_isolation" ON "school_notices"
    FOR ALL TO saas_app
    USING (school_id = current_setting('app.current_school_id', true)::uuid)
    WITH CHECK (school_id = current_setting('app.current_school_id', true)::uuid);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'saas_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "homework_items" TO saas_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "school_notices" TO saas_app;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE "homework_items", "school_notices" FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE "homework_items", "school_notices" FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        REVOKE ALL PRIVILEGES ON TABLE "homework_items", "school_notices" FROM service_role;
    END IF;
END
$$;
