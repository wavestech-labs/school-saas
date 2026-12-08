ALTER TABLE "schools" ADD COLUMN "subscription_period" TEXT;
ALTER TABLE "schools"
  ADD CONSTRAINT "schools_subscription_period_check"
  CHECK ("subscription_period" IS NULL OR "subscription_period" IN ('MONTHLY', 'YEARLY'));

CREATE TABLE "platform_subscription_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "default_trial_days" INTEGER NOT NULL DEFAULT 15,
    "grace_period_days" INTEGER NOT NULL DEFAULT 0,
    "plan_catalog" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "support_email" TEXT,
    "support_phone" TEXT,
    "updated_by_user_id" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platform_subscription_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "platform_subscription_settings_singleton_check" CHECK ("id" = 1),
    CONSTRAINT "platform_subscription_settings_trial_days_check" CHECK ("default_trial_days" BETWEEN 0 AND 365),
    CONSTRAINT "platform_subscription_settings_grace_days_check" CHECK ("grace_period_days" BETWEEN 0 AND 60),
    CONSTRAINT "platform_subscription_settings_updated_by_fkey"
      FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

ALTER TABLE "platform_subscription_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "platform_subscription_settings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "platform_subscription_settings_backend_access"
  ON "platform_subscription_settings" FOR ALL TO saas_app USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE "platform_subscription_settings" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE "platform_subscription_settings" FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    REVOKE ALL PRIVILEGES ON TABLE "platform_subscription_settings" FROM service_role;
  END IF;
END
$$;
