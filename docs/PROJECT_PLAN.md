# School SaaS Project Plan and Development Status

**Updated:** 7 December 2026
**Repository baseline:** `ac98619` — `feat: expand school ERP and harden security`
**Current status:** The local release branch contains code for the school pricing calculator and 15-day trial lifecycle. A fresh full local `pnpm verify` passed on 7 December 2026, including migration, security, load, restore, and browser workflows. Production `school-saas-production` is Healthy, has 30 tables with forced RLS, optimized tenant policies, all 70 foreign keys indexed, and the trial/subscription fields and indexes applied. Prisma migration history is still absent, and both restricted app roles remain `NOLOGIN`. Production security and health advisors show no findings; 81 unused-index notices are informational on an empty database. Supabase shows no backups. `wavesedu.vercel.app` is assigned to the Waves web project and its home page responds over HTTPS, but both API health routes return HTTP 500. The GitHub repository secret `SCHOOL_SAAS_WEB_URL` and Production Vercel setting `CORS_ORIGINS` are present. The separate API project has no environment variables. A new web deployment is needed, but none has been started. Production secrets, backups, live sign-in checks, installer release, and release access remain open in Section 7.

## 1. Objective

Deliver a secure multi-tenant school management platform for Indian CBSE/ICSE workflows, supporting SaaS and school administrators, teachers, parents, and students across web, desktop, and mobile clients.

## 2. Completed development and local verification

### Platform, API, and security

- [x] Monorepo builds successfully across API, web, desktop, mobile, and shared packages.
- [x] Versioned Prisma migration provisions the schema; separate `saas_migrator` and `saas_app` roles are configured without `BYPASSRLS` privileges.
- [x] All 25 school-scoped tables have RLS enabled and forced. Request-scoped tenant context is applied to protected Prisma model queries, including routes that do not open their own transaction.
- [x] API authentication, token revocation, subscription checks, school membership, role boundaries, and guardian-to-student ownership are exercised by API security and acceptance suites.
- [x] Concurrent school-admin requests through the restricted runtime role confirm School A and School B see only their own students.
- [x] Login, token refresh, logout, session verification, account/profile behavior, and password reset response protections have automated coverage. Reset email delivery through a real SMTP account remains an external check.
- [x] Student import, staff directory, student promotion, report cards, notifications, attendance, marks, and fee/payment API paths have automated coverage.
- [x] Bulk attendance validates duplicate input, handles idempotent retries and concurrency, and uses transactional set-based writes. Finance checks cover integer paise, payment atomicity, audit evidence, and overpayment behavior.
- [x] Audit records are append-only and tamper-evident; production configuration validation fails closed without required strong secrets and explicit origins.

### Web, desktop, and mobile clients

- [x] Real-browser QA covers SaaS administration, school-admin dashboard and student/staff directories, CSV import header editing, academic-year/fee schedule loading, teacher attendance and marks, cashier payment and printable receipt, and parent children/report-card/fees workflows.
- [x] Browser QA denies a parent request for an unrelated student and proves concurrent cross-school isolation through the runtime database role.
- [x] Browser QA is included in the unified verification pipeline. It now checks theme toggle persistence and dashboard horizontal overflow at desktop (1440px), tablet (1024px), and mobile (390px) widths.
- [x] Web session tokens use tab-scoped session storage; mobile and web clients exercise refresh/session expiry behavior. Desktop secure token storage uses Windows DPAPI through the Tauri Rust bridge.
- [x] Teacher mobile attendance and marks, parent multi-child/attendance/fees/report-card domain workflows, and desktop client build paths are implemented and have package-level checks.
- [x] Client data caching is disabled for sensitive query data; shared online-session guard locks on failed heartbeat and clears in-memory query state on lock/logout.
- [x] Main Admin includes a custom school price calculator for student count, per-student monthly price, monthly/yearly billing, setup/custom work, discount, tax, and trial days. It defaults to ₹5 per student per month for a 1,000-student example and a 15-day trial, and prepares WhatsApp/email drafts for the owner to review and send. New school accounts get a 15-day trial by default, access is blocked after the trial or paid-through date, and Main Admin can set a paid-through date. Automatic payments and renewal reminders are not built.

### Operations, recovery, and documentation

- [x] `pnpm verify` provisions an isolated disposable database, applies the committed migration, audits RLS, runs the build and suites, performs an attendance load check, runs encrypted backup/restore and tamper rejection drills, then runs real-browser QA.
- [x] Full `pnpm verify` passed on 7 December 2026 with the school trial lifecycle: it rebuilt all packages, applied all five migrations to a disposable database, and passed package, security, load, restore, and real-browser role and cross-tenant workflows, including trial expiry and paid-through renewal checks.
- [x] Latest attendance load check processed 200 batches / 1,400 records with zero errors, 160 batches/second, and p95 latency of 265.72 ms (below the 750 ms release threshold).
- [x] Encrypted local restore drill verified 31 tables and rejected altered ciphertext, forged checksum, and an incorrect key.
- [x] Production-config validation, local setup, role separation, backup/restore, rollback guidance, and go-live evidence requirements are documented in the README and operations runbook.
- [x] GitHub Actions CI runs the automated verification workflow.

## 3. Phase summary

| Phase | Status | Evidence |
| --- | --- | --- |
| Local environment and database | Complete | Clean migration, role setup, forced RLS audit, database tests, and backfill evidence |
| API integration and authorization | Complete for automated acceptance scope | API/security suites, runtime-role browser isolation, and functional workflow tests |
| Web application | Core workflows complete; visual smoke coverage complete | Browser workflows, theme persistence, and responsive dashboard smoke checks |
| Desktop and mobile clients | Code/build and package checks complete | Package tests and build; target hardware runtime checks remain open |
| Release readiness and operations | Local gates complete; production DB schema initialized | Local CI and restore drill pass; production schema/RLS and staging schema are verified; restricted prod roles/Prisma tracking, Vercel production configuration, credentials, SMTP, backups, and runtime smoke checks remain outstanding |

## 4. Verification commands

Run the complete local release-candidate pipeline from the repository root:

```powershell
pnpm verify
```

Run the synthetic production environment validation (it checks configuration without printing secret values):

```powershell
pnpm verify:production-config
```

The verification pipeline requires Docker with PostgreSQL available. See [README.md](../README.md) for local setup, [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md) for backup/restore and rollback, and [WAVES_STAGING_DEPLOYMENT.md](WAVES_STAGING_DEPLOYMENT.md) for the current Waves staging steps.

## 5. Release checklist

- [x] Monorepo build, API/database/contracts/online-guard/client test suites pass.
- [x] Tenant RLS audit shows all 25 scoped tables enabled and forced; application runtime role cannot bypass RLS.
- [x] Core browser role workflows and parent IDOR denial pass.
- [x] Responsive/theme dashboard smoke checks pass at desktop, tablet, and mobile widths.
- [x] Local encrypted backup/restore drill and tamper rejection checks pass.
- [x] Production configuration validator, health/readiness endpoints, structured error handling, and deployment/rollback documentation are present.
- [x] Waves Supabase `school-saas-staging` project is healthy in Mumbai (ap-south-1); live query confirmed 30 application tables, 25 tenant tables with forced RLS, and the expected completed initial migration record.
- [x] Web API client defaults to the same-origin `/api` route in production, matching the Next.js Fastify adapter and avoiding a localhost production URL.
- [ ] Staging migration, smoke test, rollback/recovery rehearsal, and data reconciliation pass against the actual deployment target.
- [ ] Real SMTP password-reset delivery and provider failure behavior pass.
- [ ] Production monitoring/alert destination, offsite backup storage, retention schedule, and operator access controls are configured and exercised.
- [ ] Production Windows installer is built with the school's HTTPS site and verified on the school's Windows PC; Android apps are exercised on supported devices/emulators. A local Windows 11 test build with `.invalid` showed the offline block and retry behavior, but cannot verify production launch.
- [ ] Release owner confirms real production secrets, CORS origins, database roles, TLS connections, rate limits, and deployment policy in the secret manager and target environment.

## 6. Development and security rules

- Derive tenant identity from the authenticated session; enforce it at both API authorization and PostgreSQL RLS layers.
- Treat student PII and grades as sensitive. Do not persist them to unencrypted local storage, caches, logs, or crash reports.
- Store currency as integer paise. Make financial writes transactional, retry-safe where applicable, and audit logged.
- Ship schema changes with migration, constraints, RLS policy, and compatible backfill where needed.
- Add tests for route, schema, and workflow changes. Run targeted checks and then `pnpm verify` when local infrastructure is available.
- Keep production bootstrap and reset operations explicit and guarded. Never use repository sample credentials in production.
- Update this plan when a phase changes or release evidence is added.

## 7. Outstanding release evidence and dependencies

These items cannot be completed from the current local checkout alone. The operator or release owner must provide the corresponding live infrastructure, provider account, credentials, and target hardware:

1. **Waves Supabase production:** A dedicated `school-saas-production` project (`glnpzsbtjuyswwnpksmn`, Mumbai) now contains the initial schema, six integrity constraints, and forced RLS on all 30 tables. Supabase `anon`, `authenticated`, and unused `service_role` table grants are revoked. `saas_migrator` owns the app tables and `saas_app` has runtime grants with audit-log writes protected; both roles are `NOLOGIN` until unique secrets are installed. Mark the existing migration as applied with Prisma (the Prisma history table is currently absent), verify runtime grants, then configure backups.
2. **Waves Vercel deployment:** Dedicated `school-saas` and `school-saas-api` projects exist under team `WavesTech-DevOps`. `wavesedu.vercel.app` is assigned to the Waves web project's Production environment; the HTTPS home page returns 200, while both API health routes return 500. The approved Waves Chrome profile confirms `CORS_ORIGINS=https://wavesedu.vercel.app` is set for Production; Vercel says a new deployment is needed. No database, login, email, or backup secrets are set, and no deployment was started. Do not use the personal scope, the other Chrome profile, or stale `.vercel/project.json`. Configure the remaining approved values; use `apps/web-admin` as the Next.js root and `/api` as the same-origin API base.
3. **Runtime integrations:** Configure valid SMTP credentials/sender, a managed backup passphrase, and access-controlled offsite backup storage. SMS delivery still needs a provider; in-app notifications are now persisted directly to the tenant-scoped PostgreSQL feed.
4. **Release verification:** After environment configuration, run the committed migration, role/RLS checks, health/readiness smoke tests, real browser flows, and rollback/restore rehearsal against Waves staging.
5. **Target platform hardware/toolchains:** The Windows installer now builds locally with the selected production website embedded, but it is unsigned and the site health checks fail. Verify the connection screen, retry button, and successful ERP launch on the school's Windows PC after production is ready. Android device/emulator checks for teacher and parent apps remain open.

Do not mark this project production-ready until each release checklist item above is backed by evidence from the actual target environment.
