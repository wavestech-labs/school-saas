CREATE TABLE "school_domains" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "school_id" UUID NOT NULL,
    "hostname" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "school_domains_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "school_domains_hostname_key" ON "school_domains"("hostname");
CREATE UNIQUE INDEX "school_domains_hostname_lower_key" ON "school_domains"(lower("hostname"));
CREATE INDEX "school_domains_school_id_is_primary_idx" ON "school_domains"("school_id", "is_primary");

ALTER TABLE "school_domains"
    ADD CONSTRAINT "school_domains_hostname_normalized_check"
    CHECK ("hostname" = lower("hostname") AND "hostname" ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?\.vercel\.app$');
ALTER TABLE "school_domains"
    ADD CONSTRAINT "school_domains_status_check"
    CHECK ("status" IN ('PENDING', 'PROVISIONING', 'VERIFICATION_REQUIRED', 'ACTIVE', 'FAILED'));

ALTER TABLE "school_domains"
ADD CONSTRAINT "school_domains_school_id_fkey"
FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "school_domains" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "school_domains" FORCE ROW LEVEL SECURITY;
CREATE POLICY "school_domains_api_access" ON "school_domains"
    FOR ALL TO saas_app USING (true) WITH CHECK (true);
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE "school_domains" FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE "school_domains" FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        REVOKE ALL PRIVILEGES ON TABLE "school_domains" FROM service_role;
    END IF;
END
$$;
