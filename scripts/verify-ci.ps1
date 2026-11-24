# PowerShell Full CI Verification Pipeline
$ErrorActionPreference = "Stop"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Starting Full CI Verification Pipeline (Windows / Docker)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

Write-Host "Step 1: Ensuring Docker containers (PostgreSQL 16 + Redis 7) are active..." -ForegroundColor Yellow
docker compose -f docker/docker-compose.yml up -d
if ($LASTEXITCODE -ne 0) { throw "Failed to start Docker containers" }

Write-Host "Step 2: Building all monorepo packages..." -ForegroundColor Yellow
pnpm turbo build
if ($LASTEXITCODE -ne 0) { throw "Build failed" }

Write-Host "Step 3: Synchronizing Prisma schema to PostgreSQL..." -ForegroundColor Yellow
pnpm --filter @school-saas/db db:push
if ($LASTEXITCODE -ne 0) { throw "Prisma db push failed" }

Write-Host "Step 4: Configuring dual database roles (saas_migrator & saas_app)..." -ForegroundColor Yellow
Get-Content packages/db/scripts/setup-roles.sql | docker exec -i school_saas_postgres psql -U postgres -d school_saas
if ($LASTEXITCODE -ne 0) { throw "setup-roles.sql failed" }

Write-Host "Step 5: Applying PostgreSQL Row-Level Security (RLS) policies..." -ForegroundColor Yellow
Get-Content packages/db/scripts/setup-rls.sql | docker exec -i school_saas_postgres psql -U postgres -d school_saas
if ($LASTEXITCODE -ne 0) { throw "setup-rls.sql failed" }

Write-Host "Step 6: Running Mandatory CI RLS Compliance Audit..." -ForegroundColor Yellow
$output = Get-Content packages/db/scripts/verify-rls.sql | docker exec -i school_saas_postgres psql -U postgres -d school_saas -t -A
$unprotected = if ($output) { ($output -join "`n").Trim() } else { "" }
if ($unprotected -ne "") {
  Write-Host "CRITICAL FAILURE: Found unprotected tables without forced RLS: $unprotected" -ForegroundColor Red
  exit 1
}
Write-Host "RLS Audit Passed: 0 unprotected tables detected." -ForegroundColor Green

Write-Host "Step 7: Seeding multi-tenant test data..." -ForegroundColor Yellow
pnpm --filter @school-saas/db db:seed
if ($LASTEXITCODE -ne 0) { throw "Database seed failed" }

Write-Host "Step 8: Executing test suites across all packages..." -ForegroundColor Yellow
pnpm turbo test
if ($LASTEXITCODE -ne 0) { throw "Test suites failed" }

Write-Host "Step 9: Executing Load & Stress Benchmark (1,000 attendance records)..." -ForegroundColor Yellow
pnpm --filter @school-saas/api exec tsx ../../load-tests/attendance-burst.node.ts
if ($LASTEXITCODE -ne 0) { throw "Load benchmark failed" }

Write-Host "Step 10: Executing Disaster Recovery & Tampered Backup Drill..." -ForegroundColor Yellow
powershell -ExecutionPolicy Bypass -File "$RootDir\scripts\test-disaster-recovery.ps1"
if ($LASTEXITCODE -ne 0) { throw "Disaster recovery drill failed" }

Write-Host "==========================================================" -ForegroundColor Green
Write-Host " CI Verification Pipeline Completed Successfully!" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
