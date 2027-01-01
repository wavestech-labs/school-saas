CREATE TABLE "school_email_configs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "school_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "smtp_host" TEXT NOT NULL,
    "smtp_port" INTEGER NOT NULL DEFAULT 587,
    "smtp_user" TEXT NOT NULL,
    "smtp_pass_encrypted" TEXT NOT NULL,
    "from_name" TEXT NOT NULL,
    "from_email" TEXT NOT NULL,
    "reply_to_email" TEXT,
    "notify_password_reset" BOOLEAN NOT NULL DEFAULT true,
    "notify_fee_receipt" BOOLEAN NOT NULL DEFAULT true,
    "notify_absent_alert" BOOLEAN NOT NULL DEFAULT false,
    "last_tested_at" TIMESTAMPTZ(3),
    "last_test_status" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_email_configs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "school_email_configs_port_check" CHECK ("smtp_port" >= 1 AND "smtp_port" <= 65535)
);

CREATE UNIQUE INDEX "school_email_configs_school_id_key" ON "school_email_configs"("school_id");

ALTER TABLE "school_email_configs"
ADD CONSTRAINT "school_email_configs_school_id_fkey"
FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "school_email_configs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "school_email_configs" FORCE ROW LEVEL SECURITY;

CREATE POLICY "school_email_configs_api_access" ON "school_email_configs"
    FOR ALL TO saas_app USING (true) WITH CHECK (true);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'saas_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "school_email_configs" TO saas_app;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL PRIVILEGES ON TABLE "school_email_configs" FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL PRIVILEGES ON TABLE "school_email_configs" FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        REVOKE ALL PRIVILEGES ON TABLE "school_email_configs" FROM service_role;
    END IF;
END
$$;
