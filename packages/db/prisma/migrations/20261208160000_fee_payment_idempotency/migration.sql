ALTER TABLE "fee_payments"
ADD COLUMN "idempotency_key" TEXT;

-- Preserve keys written by the previous application version before enforcing
-- uniqueness. If a key was already reused, migration fails safely for review.
UPDATE "fee_payments"
SET "idempotency_key" = substring("remarks" from '^IDEMPOTENCY:(.*)$')
WHERE "remarks" LIKE 'IDEMPOTENCY:%';

CREATE UNIQUE INDEX "fee_payments_school_id_idempotency_key_key"
ON "fee_payments"("school_id", "idempotency_key");
