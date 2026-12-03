# Multi-School Management SaaS Platform (India — CBSE/ICSE Workflows) 

Enterprise-grade, multi-tenant School Management SaaS platform engineered with strict PostgreSQL Row-Level Security (RLS), Zero-Disk PII storage, 4-layer server authorization, and cross-platform clients (Web, Desktop, Mobile).

---

## Architecture Overview

```mermaid
flowchart TD
    ClientWeb["Web Admin (Next.js 15)"]
    ClientWin["Desktop Windows (Tauri 2 + DPAPI)"]
    ClientTeacher["Mobile Teacher (Expo APK)"]
    ClientParent["Mobile Parent (Expo App)"]

    SharedGuard["@school-saas/online-guard (Zero-Cache & 15s Heartbeat)"]
    SharedContracts["@school-saas/contracts (Zod Schemas & DTOs)"]

    ClientWeb --> SharedGuard
    ClientWin --> SharedGuard
    ClientTeacher --> SharedGuard
    ClientParent --> SharedGuard

    SharedGuard --> FastifyAPI["REST API (Fastify, Vercel-ready)"]
    SharedContracts --> FastifyAPI

    FastifyAPI --> PG["PostgreSQL 16 (Strict Dual-Role RLS)"]
```

---

## Monorepo Layout

```text
school-saas/
├── apps/
│   ├── api/                    # Fastify REST API, 4-layer auth, durable in-app notifications
│   ├── web-admin/              # Next.js 15 (SaaS Admin + School Admin Portal)
│   ├── desktop-win/            # Tauri 2 + Vite + React (Windows DPAPI secure storage)
│   ├── mobile-teacher/         # Expo Android App (Attendance roll-call)
│   └── mobile-parent/          # Expo Android App (Multi-child, attendance & fees)
├── packages/
│   ├── db/                     # Prisma schema, SQL RLS migrations, dual roles
│   ├── contracts/              # Shared Zod schemas, enums, grading algorithms
│   ├── online-guard/           # Shared heartbeat, zero-cache QueryClient, LockOverlay
│   ├── ui-web/                 # Shared React + Tailwind CSS design system
│   └── config/                 # Workspace tsconfig, eslint configs
├── docker/
│   └── docker-compose.yml      # PostgreSQL 16 service
├── load-tests/
│   └── attendance-burst.k6.js  # k6 morning attendance rush benchmark
├── scripts/
│   ├── verify-ci.ps1           # Full CI pipeline verification (Windows / Docker)
│   ├── verify-ci.sh            # Full CI pipeline verification (Linux / POSIX)
│   ├── backup-db.ps1           # AES-256 PBKDF2 encrypted database backup
│   └── restore-db.ps1          # Decryption, checksum check & restore drill
└── .github/
    └── workflows/ci.yml        # GitHub Actions continuous integration workflow
```

---

## Core Engineering Rules Enforced

1. **Rule 1: Zero-Disk PII:** Student PII, attendance, and grades are strictly forbidden from SQLite or unencrypted disk. TanStack Query is configured with `gcTime: 0, staleTime: 0`. Background heartbeat verifies session every 15 seconds; memory is purged on network disconnect.
2. **Rule 2: Fail-Closed Dual-Role RLS:** Database queries run under the unprivileged role `saas_app` (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`). All 25 school-scoped tables have `FORCE ROW LEVEL SECURITY` with transaction-scoped `set_config('app.current_school_id', schoolId, true)`. Unset tenant context returns 0 rows.
3. **Rule 3: 4-Layer Authorization:**
   - Layer 1: JWT & database `token_version` kill-switch.
   - Layer 2: School subscription state gate (`ACTIVE` vs `SUSPENDED`).
   - Layer 3: School membership role validation (`SCHOOL_ADMIN`, `TEACHER`, `PARENT`).
   - Layer 4: Relational guardian authorization (`student_guardians`).
4. **Rule 4: Financial Integrity:** All amounts stored as integer paise (`BIGINT`). Bulk operations require unique idempotency keys. Sensitive actions write tamper-evident records to `audit_logs`.

---

## Quickstart & Local Development

### 1. Prerequisites
- Node.js `>= 20`
- `pnpm >= 10`
- Docker Desktop with WSL2 backend

### 2. Start Infrastructure
```bash
docker compose -f docker/docker-compose.yml up -d
```

### 3. Install Dependencies & Build Monorepo
```bash
pnpm install
pnpm turbo build
```

### 4. Database Setup & RLS Configuration

Configure `DATABASE_URL`, `MIGRATOR_DATABASE_URL`, and `APP_DATABASE_URL` for the local Docker PostgreSQL service before running database commands. The development defaults target the local `school_saas` database.

```bash
# Create the runtime and migrator roles
Get-Content packages/db/scripts/setup-roles.sql | docker exec -i school_saas_postgres psql -U postgres -d school_saas

# Apply committed Prisma migrations using DATABASE_URL for saas_migrator
pnpm --filter @school-saas/db db:deploy

# Apply RLS policies and financial constraints; verify all 25 tenant tables
pnpm --filter @school-saas/db exec tsx scripts/apply-p0-hardening.ts

# Verify 0 unprotected tables in RLS audit
Get-Content packages/db/scripts/verify-rls.sql | docker exec -i school_saas_postgres psql -U postgres -d school_saas -t -A

# For an existing development database, back up first, then run the compatible data backfill
pnpm --filter @school-saas/db exec tsx scripts/backfill-p1.ts

# Seed test tenants on a disposable development database only; use SEED_DATABASE_URL for a privileged seed connection
pnpm --filter @school-saas/db db:seed
```

### 5. Start Development Servers
```bash
# Start Fastify API (port 4000)
pnpm --filter @school-saas/api dev

# Start Next.js Web Admin (port 3000)
pnpm --filter @school-saas/web-admin dev

# Start Windows Desktop (Vite dev)
pnpm --filter @school-saas/desktop-win dev

# Start Mobile Apps (Expo)
pnpm --filter @school-saas/mobile-teacher start
pnpm --filter @school-saas/mobile-parent start
```

---

## Verification & Automated Test Suites

Run the unified CI verification pipeline:
```powershell
.\scripts\verify-ci.ps1
```
Or on Linux/macOS:
```bash
./scripts/verify-ci.sh
```
See [docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md) for role separation, production configuration, backup, restore, and rollback guidance.

**Current Test Coverage:**
- `@school-saas/contracts`: 6 validation tests.
- `@school-saas/db`: 15 PostgreSQL RLS, tenant isolation, and integrity tests.
- `@school-saas/online-guard`: 11 zero-cache, session lock, and memory purge tests.
- `@school-saas/api`: 55 authentication, authorization, academics, finance, workflow, and health tests.
- `@school-saas/mobile-teacher`: 3 attendance state tests; `@school-saas/mobile-parent`: 1 parent data-domain test.
- `@school-saas/desktop-win`: 2 secure token storage tests; `@school-saas/web-admin`: 2 session token and refresh tests.
- Run `pnpm test` for the complete unit/integration suite and `pnpm verify:production-config` with deployment secrets loaded for the production configuration gate.

---

## Disaster Recovery & Backups

### Automated Encrypted Backup
```powershell
.\scripts\backup-db.ps1
```
- Custom-format `pg_dump`
- AES-256-CBC with PBKDF2-SHA256 (600,000 iterations), a fresh random salt and IV, and HMAC-SHA256 authentication
- SHA-256 checksum for transfer corruption detection; authenticated HMAC is checked before decryption
- Backup retention and offsite storage must be configured by the deployment operator

### Test Restore Drill
```powershell
.\scripts\restore-db.ps1
```
- Validates checksum and HMAC before decrypting the encrypted dump
- Requires `BACKUP_PASSPHRASE` with at least 20 characters; no shared default key exists
- Restores into temporary `school_saas_restore_drill` database
- The local CI PowerShell pipeline tests healthy restore, modified ciphertext, forged checksum, and wrong-key rejection
- Deployment retention, access control, and staging restore still require real infrastructure and operator credentials
