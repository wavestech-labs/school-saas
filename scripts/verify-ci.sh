#!/usr/bin/env bash
set -euo pipefail

echo "=========================================================="
echo " Starting Full CI Verification Pipeline (Local / Docker)"
echo "=========================================================="

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

echo "Step 1: Ensuring Docker containers (PostgreSQL 16 + Redis 7) are active..."
docker compose -f docker/docker-compose.yml up -d

echo "Step 2: Building all monorepo packages..."
pnpm turbo build

echo "Step 3: Synchronizing Prisma schema to PostgreSQL..."
pnpm --filter @school-saas/db db:push

echo "Step 4: Configuring dual database roles (saas_migrator & saas_app)..."
docker exec -i school_saas_postgres psql -U postgres -d school_saas < packages/db/scripts/setup-roles.sql

echo "Step 5: Applying PostgreSQL Row-Level Security (RLS) policies..."
docker exec -i school_saas_postgres psql -U postgres -d school_saas < packages/db/scripts/setup-rls.sql

echo "Step 6: Running Mandatory CI RLS Compliance Audit..."
UNPROTECTED=$(docker exec -i school_saas_postgres psql -U postgres -d school_saas -t -A < packages/db/scripts/verify-rls.sql)
if [ -n "$UNPROTECTED" ]; then
  echo "CRITICAL FAILURE: Found unprotected tables without forced RLS:"
  echo "$UNPROTECTED"
  exit 1
fi
echo "RLS Audit Passed: 0 unprotected tables detected."

echo "Step 7: Seeding multi-tenant test data..."
pnpm --filter @school-saas/db db:seed

echo "Step 8: Executing test suites across all packages..."
pnpm turbo test

echo "=========================================================="
echo " CI Verification Pipeline Completed Successfully!"
echo "=========================================================="
