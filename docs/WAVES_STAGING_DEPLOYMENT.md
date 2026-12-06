# Waves staging deployment checklist

## Current Waves resources

- Supabase organization: Waves Technologies
- Supabase project: `school-saas-staging`
- Project reference: `egjewxvdgqivxvuglteu`
- Region: Mumbai (`ap-south-1`)
- Project health: Healthy
- Application schema: initial migration applied and verified
- Verified database state: 30 application tables, 25 tenant tables with forced RLS, and the matching Prisma migration history record
- Backups: none
- Vercel team: `WavesTech-DevOps`
- Vercel projects: `school-saas` (web) and `school-saas-api` (API); both are dedicated school projects, separate from `waves-platform`
- Verified deployment identity: prior commits authored as `wavestech-labs` with `wavestech.devops@gmail.com` passed both Vercel project checks; recent commits authored as `wavestechnology-co` were blocked. Keep this identity repo-local and use it for future release commits.
- Local Vercel CLI: authenticated to a non-Waves account; do not use it for this checkout. The current `.vercel/project.json` is stale and points to a personal project.
- Vercel connector: currently authenticated as a personal account; do not use it for this project. The Supabase connector has a separate Waves connection; Vercel still needs authorized Waves team access.

## Current Waves production database

- Project: `school-saas-production`
- Project reference: `glnpzsbtjuyswwnpksmn`
- Region: Mumbai (`ap-south-1`)
- Project status: healthy; quoted at $0/month at creation
- Schema: reviewed initial schema applied; 30 empty application tables
- Security: forced RLS verified on all 30 tables; no direct table grants to Supabase `anon`, `authenticated`, or unused `service_role`; explicit deny policies on the five formerly unprotected tables
- Roles: `saas_migrator` owns the 30 app tables; `saas_app` has runtime table access with audit-log updates/deletes blocked. Both remain `NOLOGIN` until managed passwords are available. Future table grants default only to `saas_app`.
- Integrity: all six configured financial and marks constraints are present
- Credentials: restricted `saas_migrator` and `saas_app` role shells exist as `NOLOGIN`; no production passwords or application credentials are configured
- Backend access: role-specific RLS policies are ready on the core login and permission tables; the browser-facing Supabase API roles have no table grants
- Migration tracking: Supabase records five dashboard migrations, but `public._prisma_migrations` does not exist. After creating the restricted migrator login and setting `MIGRATOR_DATABASE_URL`, run `prisma migrate resolve --applied 20261130150000_initial`, then verify the baseline before running future migrations. Do not run the initial migration again.
- Data: the project is empty and must remain separate from `school-saas-staging` and `waves-platform`.

Treat this Supabase project as staging only; do not point production data at it. The reviewed initial migration was applied transactionally in the Waves SQL Editor because the generated database password was unavailable. The SQL created the canonical Prisma migration-history row, schema constraints, and forced tenant RLS. A follow-up read-only query confirmed 30 application tables, all 25 expected forced-RLS tables, and one matching completed migration record. Reconcile this dashboard-applied state with the restricted migrator role before the next schema change.

## 1. Database credentials and roles

1. In the Waves Supabase dashboard, set a new database password for the `postgres` account. The previous generated password was not retained. Keep the new password in the Waves password manager; do not send it in chat.
2. Create unique, high-entropy passwords for the `saas_migrator` and `saas_app` roles. Use the SQL in `packages/db/scripts/setup-roles.sql` as a reference, but **do not run that file unmodified**: its passwords are local Docker/CI samples. Substitute the two managed secrets in a temporary copy or execute the role statements in Supabase SQL Editor. Preserve `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, application table ownership, limited schema grants, runtime grants, and default privileges. Keep Supabase's `public` schema owner unchanged.
3. Build the connection strings from the Waves Supabase Connect panel. Prefer the session pooler for migration operations and the provider-recommended pooled connection for Vercel runtime. Keep passwords URL-encoded.

## 2. Verify the reviewed schema

The initial schema is already present. After setting up the restricted database roles and obtaining a secure migrator connection, confirm Prisma agrees with the existing migration history before applying any future migration:

```powershell
pnpm --filter @school-saas/db exec prisma migrate deploy
```

Do not reapply the initial migration. Run the RLS verifier and compare the migration checksum against `packages/db/prisma/migrations/20261130150000_initial/migration.sql`. Do not apply `setup-rls.sql` or `setup-constraints.sql` again unless a reviewed change requires it. Never run the destructive `scripts/clean-reset-production.ts` or demo `packages/db/prisma/seed.ts` against this project.

Create the initial platform administrator only after the migration and RLS checks pass. Set `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` in a secure one-time shell environment before running `scripts/bootstrap-superadmin.ts`; do not use the script's generated-password mode because it prints that password to stdout.

## 3. Vercel project

The dedicated `school-saas` and `school-saas-api` projects already exist in the Waves Vercel team. Do not select or modify `waves-platform`. The local global Vercel login belongs to a different account; do not run project commands against it. The latest branch checks succeeded, but the approved Waves browser session is not currently available to inspect or change project settings. Never use this checkout's stale `.vercel` directory for deploys.

For release commits, use the Waves GitHub identity already accepted by both Vercel projects: `Saransh Rai <wavestech.devops@gmail.com>` (`wavestech-labs`). Configure it only in this repository with `git config --local user.name "Saransh Rai"` and `git config --local user.email "wavestech.devops@gmail.com"`; do not change global Git settings or author commits as the personal `rsaransh72` account. On 2026-12-06, the latest `codex/production-readiness` commit received successful Vercel checks for both dedicated school projects. Those checks prove branch deployments only; they do not prove the production environment is configured or that the client domain is live. The default active GitHub login is personal, so use the saved Waves GitHub identity for this repository without switching the shared account.

- Framework: Next.js
- Root directory: `apps/web-admin`
- Monorepo/workspace installation: enabled; use the repository root `pnpm-lock.yaml`
- Production web API base: `/api` (the Next.js catch-all route runs Fastify in the same project)

Configure production environment variables only in the Waves Vercel project settings:

- `NODE_ENV=production`
- `DATABASE_URL` and `MIGRATOR_DATABASE_URL` using `saas_migrator`
- `APP_DATABASE_URL` using restricted role `saas_app`
- `JWT_SECRET` (unique random value, at least 32 characters)
- `CORS_ORIGINS` (the exact HTTPS Vercel origin)
- `NEXT_PUBLIC_API_URL=/api`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `WEB_APP_URL`
- `BACKUP_PASSPHRASE` (unique managed value, at least 20 characters)

For the Windows ERP installer, set the GitHub repository secret `SCHOOL_SAAS_WEB_URL` to the same exact HTTPS website origin. The `Windows ERP Installer` workflow uses it as `VITE_APP_URL`. The installer starts from a bundled connection screen, checks `/api/health/ready` through a narrowly scoped native command, then opens the hosted ERP. Do not add `tauri.localhost` to production CORS; the hosted page uses its same-origin API and receives no Tauri command permissions. `VITE_API_URL` and `EXPO_PUBLIC_API_URL` are only needed if the separate local attendance desktop screen or mobile clients are released.

Do not add `.env`, `.env.*`, `.vercel`, `node_modules`, backups, or local database files to an upload. The prepared source package excludes them.

School alerts dispatched without a phone number are stored in the tenant-scoped PostgreSQL in-app notification feed. Phone-based SMS is not configured; those requests return a clear 503 response and are not reported as delivered.

## 4. Release checks

After configuring the database and Vercel secrets:

1. Run the production-config gate without printing secrets.
2. Confirm `/api/health/live` returns HTTP 200 and `/api/health/ready` returns HTTP 200 with the database ready.
3. Create the initial administrator using the one-time bootstrap procedure; sign in through the Waves live URL and verify account access.
4. Run role-specific smoke flows, tenant-isolation checks, password-reset email delivery, and a backup/restore rehearsal against staging.
5. Review the verified URL and deployment status before promoting or sharing the link.

The project is not launch-ready until production database credentials and Prisma migration tracking, SMTP, backups, client-domain deployment, Windows installer, and live role-specific checks above have passed. The Waves staging project is not the production database.
