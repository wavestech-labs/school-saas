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

    SharedGuard --> FastifyAPI["REST API (Fastify + BullMQ)"]
    SharedContracts --> FastifyAPI

    FastifyAPI --> Redis["Redis 7 (Rate Limit, BullMQ)"]
    FastifyAPI --> PG["PostgreSQL 16 (Strict Dual-Role RLS)"]
```

---

## Monorepo Layout

```text
school-saas/
├── apps/
│   ├── api/                    # Fastify REST API, 4-layer auth, BullMQ queues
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
│   └── docker-compose.yml      # PostgreSQL 16 + Redis 7 services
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
2. **Rule 2: Fail-Closed Dual-Role RLS:** Database queries run under the unprivileged role `saas_app` (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`). Every tenant table has `FORCE ROW LEVEL SECURITY` with transaction-scoped `set_config('app.current_school_id', schoolId, true)`. Unset tenant context returns 0 rows.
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
```bash
# Push Prisma schema to PostgreSQL
pnpm --filter @school-saas/db db:push

# Apply dual roles and RLS policies
Get-Content packages/db/scripts/setup-roles.sql | docker exec -i school_saas_postgres psql -U postgres -d school_saas
Get-Content packages/db/scripts/setup-rls.sql | docker exec -i school_saas_postgres psql -U postgres -d school_saas

# Verify 0 unprotected tables in RLS audit
Get-Content packages/db/scripts/verify-rls.sql | docker exec -i school_saas_postgres psql -U postgres -d school_saas -t -A

# Seed test tenant data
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

**Test Coverage:**
- `@school-saas/db`: 5/5 PostgreSQL RLS multi-tenant isolation tests.
- `@school-saas/online-guard`: 5/5 zero-cache and memory purging tests.
- `@school-saas/api`: 17/17 security, control plane, CBSE/ICSE grading, report cards, TC issuance, and BullMQ notification tests.

---

## Disaster Recovery & Backups

### Automated Encrypted Backup
```powershell
.\scripts\backup-db.ps1
```
- Custom-format `pg_dump`
- AES-256 symmetric encryption (PBKDF2 SHA-256 with 50,000 iterations)
- SHA-256 checksum generation
- 7-day automated retention rotation

### Test Restore Drill
```powershell
.\scripts\restore-db.ps1
```
- Validates SHA-256 checksum
- Decrypts dump with passphrase
- Restores into temporary `school_saas_restore_drill` database
- Audits public tables and cleans up
