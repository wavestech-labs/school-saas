ALTER TABLE "schools"
  ADD COLUMN "trial_ends_at" TIMESTAMPTZ(3),
  ADD COLUMN "subscription_ends_at" TIMESTAMPTZ(3);

CREATE INDEX "schools_trial_ends_at_idx" ON "schools"("trial_ends_at");
CREATE INDEX "schools_subscription_ends_at_idx" ON "schools"("subscription_ends_at");
