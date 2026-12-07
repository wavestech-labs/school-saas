# Release and Operations Runbook

This runbook describes the release steps the repository supports. It does not assume a cloud provider. Production or staging credentials, a mail provider, monitored alert destination, and a target platform must be supplied by the operator.

## 1. Release gate

1. Use a clean checkout and install the pinned workspace dependencies with `pnpm install --frozen-lockfile`.
2. Load deployment environment variables from the secret manager. Do not copy `.env.example` values into a live environment.
3. Run `pnpm verify:production-config`. It checks required secret lengths, database role names, TLS URLs, HTTPS origins, SMTP settings, and backup-key length without printing secret values.
4. Run `pnpm turbo build`, `pnpm test`, and the disposable local release pipeline (`pnpm verify`) before promoting a release.
5. Confirm CI is green and review the migration, RLS, and constraint SQL in the release diff.

## 2. Database roles and schema changes

- `saas_app` is the API runtime role. It must remain `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS` and must not own tenant tables.
- `saas_migrator` owns application tables and applies Prisma migrations. It must remain non-superuser and `NOBYPASSRLS`; the Supabase-managed `public` schema keeps its existing owner.
- `SEED_DATABASE_URL` and `TEST_DATABASE_URL` are privileged local/CI-only connections. Never set either in an application runtime deployment.
- `packages/db/scripts/setup-roles.sql` contains local-only sample role passwords for Docker/CI. Provision unique production passwords out of band and do not use those sample passwords.
- For the new Waves production database, the reviewed initial schema and hardening are already applied through Supabase. After provisioning the restricted migrator, mark the existing baseline with `prisma migrate resolve --applied 20261130150000_initial`; do not replay the initial migration. Confirm `prisma migrate status` and `verify-rls.sql` before starting the API. For a new empty database, use the reviewed migration and hardening scripts as the migrator.
- Take a verified backup before any production schema change. Use additive changes where possible. This repository has no tested automated schema rollback; recover by restoring a verified backup to a separate database and redirecting traffic only after validation.

## 3. Application startup and health

- Set `NODE_ENV=production`, a unique `JWT_SECRET` of at least 32 characters, explicit HTTPS `CORS_ORIGINS`, `APP_DATABASE_URL`, `DATABASE_URL`/`MIGRATOR_DATABASE_URL`, and HTTPS client API URLs. The Windows installer opens the hosted ERP on its HTTPS website origin, so it does not need a `tauri.localhost` CORS exception.
- Configure SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `WEB_APP_URL`) before enabling account recovery.
- Configure `/health/live` as the process liveness probe and `/health/ready` as the readiness probe. Readiness returns HTTP 503 if PostgreSQL is unavailable.
- Forward structured API logs to the deployment log service. Authorization and cookie headers are redacted; internal error details are returned to clients only as a generic message.
- In-app notifications are stored durably in PostgreSQL. SMS delivery is not configured; phone-only dispatch requests fail explicitly. Alerts are not wired to a provider in this repository. The operator must alert on sustained readiness failures, process restarts, email delivery failures, elevated 5xx rates, backup age, and failed restore drills.

## 4. Backup, restore, and retention

- Set `BACKUP_PASSPHRASE` from a managed secret with at least 20 characters. The file format uses PBKDF2-SHA256 (600,000 iterations), random salt and IV, AES-256-CBC encryption, an HMAC-SHA256 authenticity tag, and a SHA-256 transfer checksum.
- Run `scripts/backup-db.ps1` in an authorized backup environment. The script expects the local Docker container name `school_saas_postgres`; adapt the transport for a managed PostgreSQL service rather than exposing a public database.
- Store encrypted artifacts and their checksum in access-controlled offsite storage. Define retention and deletion policy in the storage provider; no automatic production retention schedule is configured here.
- Restore to a new isolated database first. `scripts/restore-db.ps1` requires explicit `-ReplaceTarget` for a non-drill target. Verify table counts, tenant isolation, and application smoke tests before switching traffic.
- `pnpm verify` runs a disposable backup/restore drill and rejects modified ciphertext, forged checksums, and wrong keys. Run a separate staging restore with the actual infrastructure before release.

## 5. Rollback and incident response

1. Stop promotion and keep the previous application image available.
2. For an application-only regression, route traffic back to the previous image and confirm readiness and core role workflows.
3. For data corruption or an incompatible schema change, stop writes, restore the latest verified backup into a separate database, validate financial totals and tenant isolation, then point the application at the restored database.
4. Revoke sessions by incrementing affected users' `token_version`; rotate JWT, DB, SMTP, and backup secrets if compromise is suspected.
5. Record the incident timeline and restore point. Do not delete the original database or backup until the restored service has passed reconciliation and stakeholder review.

## 6. Go-live evidence still required

- Before calling this production-ready, the release owner must provide or configure these items in the Waves-owned production systems: (1) the final school ERP HTTPS domain, (2) managed connection secrets and enabled restricted logins for the existing `school-saas-production` database, (3) production Vercel variables and domain settings in the dedicated projects, (4) a working SMTP account, and (5) access-controlled offsite backup storage with a retention period. The existing Waves Chrome session can access the Vercel team. Do not reuse the staging database or the stale personal `.vercel` project link.
- GitHub Actions run `47664872172` passed on application commit `8429a099659b6cc769773d01bdb2ec6cac0bea08`. Current read access to the configured `wavestech-labs/school-saas` remote fails with `Repository not found`; the GitHub connector also returns 404 for that repository. The current GitHub secrets and check runs could not be reverified. Do not switch the shared/default account to a personal scope.
- A production Windows release still needs the school's final HTTPS domain and repository secret `SCHOOL_SAAS_WEB_URL`. The local `.invalid` test artifact is unsigned and not deliverable. The production installer must be built and its hosted launch smoke-tested on a supported school PC.
- Choose and configure an Authenticode signing certificate before broad client distribution. The current workflow produces an unsigned installer.
- Agree with the client on the initial subscription plan, billing period, renewal date, suspension/grace rules, and support contact. Main Admin currently supports manual plan and school-status management; automatic billing and subscription expiry are not implemented.
- The Waves staging Supabase project already has the initial migration and forced-RLS tables. Keep it separate from production; use it for a rehearsal of restricted-role migrations, checksums, runtime grants, and supported-role smoke flows against the staging web deployment.
- The Supabase connector has a separate Waves Technologies connection and `school-saas-production` now exists. The existing Waves Chrome session lists Vercel team `waves-tech-dev-ops` and its dedicated school projects. The Vercel MCP connector returns 403 and its consent-link action returns 404 for the team; the local CLI is personal. Use the existing Waves Chrome session for Vercel work, and do not use the stale `.vercel` link.
- The production database currently has the reviewed schema and forced RLS. Restricted `saas_migrator`/`saas_app` role shells and backend-only policies exist, but both roles are `NOLOGIN`; the Prisma migration-history baseline is absent. A live attempt to apply the trial migration was rejected because the migration connection does not own `schools`; the `postgres` role has admin membership in `saas_migrator` but cannot `SET ROLE`. Do not change that membership without approval from the Supabase project owner. Provision unique credentials through the Waves secret manager, reconcile the baseline with Prisma `migrate resolve`, then validate runtime grants and apply later migrations as `saas_migrator`. Use HTTPS for the school ERP; HTTP exposes sign-in and school traffic to network interception.
- On 7 December 2026, the current Vercel projects had no environment variables, and health requests returned HTTP 500 because Prisma received an undefined datasource URL. Local commit `abdc88f` lets liveness start without a database URL and keeps readiness fail-closed at HTTP 503. This fix is not deployed yet. Configure production secrets, release the fix, then require `/api/health/live` HTTP 200 and `/api/health/ready` HTTP 200 before live sign-in testing.
- The production RLS optimization is applied to all 25 tenant policies. The performance advisor reports no `auth_rls_initplan` warnings. On 7 December 2026, an additive migration also added indexes for all 42 foreign keys previously flagged by the advisor; a read-only catalog check confirmed 70 foreign keys total and zero without a supporting index. The only remaining performance finding is 81 unused indexes, an informational result expected for an empty production database before client traffic. Do not remove those indexes until real workload metrics are collected.
- The index migration used the existing Waves Supabase administrative path. A catalog check shows a `postgres` to `saas_migrator` membership granted by `supabase_admin` with admin option enabled and `SET`/inherit disabled. This is not a temporary membership from the index migration; confirm its intended lifecycle with the Supabase project owner before changing it.
- Build the Windows installer with `VITE_APP_URL` set to the dedicated HTTPS web ERP origin using `pnpm --filter @school-saas/desktop-win bundle`. The bundled startup screen checks the hosted readiness endpoint and shows a retry message if the website/database is unavailable, then opens the same full hosted ERP used by the web deployment. The hosted page receives no Tauri native permissions; the local startup screen gets only its readiness-check command. The manual GitHub Actions workflow `Windows ERP Installer` reads this value from the repository secret `SCHOOL_SAAS_WEB_URL`, rejects missing, non-HTTPS, non-origin, local, and reserved example URLs before building, and uploads the `.exe` artifact for 14 days.
- CI also builds the Windows package with the reserved `.invalid` test address to check compilation and packaging. That build is not a client installer. Only provide the installer artifact from the manual workflow after configuring the school's real HTTPS address and testing it on a supported Windows PC.
- A local Windows 11 packaging and UI check on 7 December 2026 succeeded with the reserved `.invalid` address: the offline block screen appeared and the retry button retried while remaining blocked. The generated local installer is unsigned and not for distribution; successful hosted ERP launch still needs the real production URL and site.
- The installer workflow does not sign the Windows executable. Obtain an Authenticode signing certificate and add signing to the release process before broad distribution to reduce Windows SmartScreen warnings.
- The source screen used for local desktop development supports sign-in, school selection, and daily attendance only. Release builds replace it with the hosted ERP. The remote site receives no Tauri native permissions; keep the hosted web app's origin exact and do not add it to a capability that grants native commands.
- Database outages are blocked by the bundled startup readiness check and the hosted ERP's online guard. Internet loss while the ERP is open locks its screens. There is no offline copy of school data.
- A configured SMTP account must prove password reset delivery and failure handling.
- A monitoring/alert destination, backup storage, retention policy, and operator access policy must be configured.
- Windows Rust/Tauri packaging and Android device/emulator runtime checks must pass on supported target hardware.
