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
- `saas_migrator` owns the application schema and applies Prisma migrations. It must remain non-superuser and `NOBYPASSRLS`.
- `SEED_DATABASE_URL` and `TEST_DATABASE_URL` are privileged local/CI-only connections. Never set either in an application runtime deployment.
- `packages/db/scripts/setup-roles.sql` contains local-only sample role passwords for Docker/CI. Provision unique production passwords out of band and do not use those sample passwords.
- Apply the schema through the reviewed migration in `packages/db/prisma/migrations`; then apply `setup-rls.sql` and `setup-constraints.sql` as the migrator. Confirm `verify-rls.sql` returns no rows before starting the API.
- Take a verified backup before any production schema change. Use additive changes where possible. This repository has no tested automated schema rollback; recover by restoring a verified backup to a separate database and redirecting traffic only after validation.

## 3. Application startup and health

- Set `NODE_ENV=production`, a unique `JWT_SECRET` of at least 32 characters, explicit `CORS_ORIGINS`, `APP_DATABASE_URL`, `DATABASE_URL`/`MIGRATOR_DATABASE_URL`, and HTTPS client API URLs.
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

- A real staging database and deployment target must apply the migration and smoke-test the supported roles.
- A configured SMTP account must prove password reset delivery and failure handling.
- A monitoring/alert destination, backup storage, retention policy, and operator access policy must be configured.
- Windows Rust/Tauri packaging and Android device/emulator runtime checks must pass on supported target hardware.
