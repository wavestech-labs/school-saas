#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

DB_NAME="school_saas_ci_$(openssl rand -hex 6)"
ADMIN_URL="postgresql://postgres:postgrespassword@localhost:5432/${DB_NAME}?schema=public"
MIGRATOR_URL="postgresql://saas_migrator:migrator_secret_password@localhost:5432/${DB_NAME}?schema=public"
APP_URL="postgresql://saas_app:app_runtime_password@localhost:5432/${DB_NAME}?schema=public"

cleanup() {
  docker exec school_saas_postgres psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
    -c "DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE);" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "Starting local PostgreSQL..."
docker compose -f docker/docker-compose.yml up -d
docker exec school_saas_postgres psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c "CREATE DATABASE ${DB_NAME};"

echo "Building monorepo..."
pnpm turbo build

export DATABASE_URL="$MIGRATOR_URL"
export MIGRATOR_DATABASE_URL="$MIGRATOR_URL"
export APP_DATABASE_URL="$APP_URL"
export SEED_DATABASE_URL="$ADMIN_URL"
export TEST_DATABASE_URL="$ADMIN_URL"
export JWT_SECRET="local-ci-only-jwt-key-change-for-production-32chars"
export NODE_ENV="test"

echo "Configuring least-privilege roles, schema, and RLS in ${DB_NAME}..."
docker exec -i school_saas_postgres psql -U postgres -d "$DB_NAME" -v ON_ERROR_STOP=1 \
  < packages/db/scripts/setup-roles.sql
pnpm --filter @school-saas/db db:deploy
pnpm --filter @school-saas/db exec tsx scripts/apply-p0-hardening.ts
UNPROTECTED="$(docker exec -i school_saas_postgres psql -U postgres -d "$DB_NAME" -v ON_ERROR_STOP=1 -t -A \
  < packages/db/scripts/verify-rls.sql)"
if [[ -n "${UNPROTECTED//[$'\t\r\n ']/}" ]]; then
  echo "RLS audit found unprotected tenant tables:"
  echo "$UNPROTECTED"
  exit 1
fi

echo "Seeding only the disposable database and running all package tests..."
pnpm --filter @school-saas/db db:seed
pnpm test
pnpm --filter @school-saas/api exec tsx ../../load-tests/attendance-burst.node.ts

echo "Local verification passed for ${DB_NAME}. The disposable database will now be removed."
