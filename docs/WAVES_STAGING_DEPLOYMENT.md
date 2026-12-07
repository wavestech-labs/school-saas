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
- Vercel: the existing Waves Chrome session is signed into team `waves-tech-dev-ops` and lists the dedicated `school-saas` and `school-saas-api` projects. The Vercel MCP connector still returns 403 for that team, and its consent-link action returns 404 even when given the team ID. The local CLI remains authenticated to a personal account; do not use it for this checkout.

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
- Migration tracking: Supabase records 16 dashboard migrations, but production `public._prisma_migrations` does not exist. A live schema check confirms the initial schema, security/performance changes, foreign-key indexes, and trial/subscription columns are present. After the restricted migrator login is provisioned, mark all five reviewed Prisma migrations as applied with `prisma migrate resolve` in timestamp order, then verify `prisma migrate status`. Do not rerun their SQL on this database.
- Data: the project is empty and must remain separate from `school-saas-staging` and `waves-platform`.

## Current Vercel production observations (7 December 2026)

- The owner selected `https://wavesedu.vercel.app` as the client-facing address; it is assigned to the Waves web project's Production environment and its HTTPS home page returns 200.
- The current `school-saas` Production deployment is Ready as a Vercel build, but it still runs `main` commit `fa80aa0` from 4 December. A Ready deployment status does not prove the app is operational.
- The latest visible preview for `codex/production-readiness` is commit `0e2d81a` and is Ready as a build. GitHub Actions run `47804112673` passed all three jobs, including the Windows installer package build. The preview readiness route returns 500 because `JWT_SECRET` is missing. These checks do not make it a Production release.
- The Waves `school-saas` Production project has the non-secret settings `CORS_ORIGINS=https://wavesedu.vercel.app`, `NEXT_PUBLIC_API_URL=/api`, and `WEB_APP_URL=https://wavesedu.vercel.app`. Live logs on the current Production deployment show `DATABASE_URL` is missing. A new Production deployment is still needed after the secret values are configured. The separate `school-saas-api` project has no environment variables; the first release uses the web project's same-site `/api` route. No production database logins or email settings are configured.
- The production Supabase project is on the Free plan and shows no backups. Supabase's official backup documentation states the Free plan does not include scheduled backups; Pro includes 7 days of daily backups, which remain in Supabase. Offsite storage, retention, monitoring, and a restore drill are not configured. No Production release was made.
- The owner selected `https://wavesedu.vercel.app` as the client website and it is assigned to the Waves web project. Use HTTPS; plain HTTP exposes sign-in and school data.

This is the dedicated production database project, not a staging database. It is still empty and must not receive client data until production logins, application secrets, hosting, email, and offsite backups are configured and verified. The reviewed initial schema and security hardening were applied to this project. Production currently has 30 application tables, all with forced RLS; there are no direct table grants to Supabase `anon`, `authenticated`, or unused `service_role` roles. The Prisma `_prisma_migrations` table is absent, so the migration baseline is not yet reconciled. After restricted migrator credentials are provisioned, mark the baseline as applied with Prisma and verify it before future migrations; do not reapply the initial schema.

## 1. Database credentials and roles

1. In the Waves Supabase dashboard, set a new database password for the `postgres` account. The previous generated password was not retained. Keep the new password in the Waves password manager; do not send it in chat.
2. Create unique, high-entropy passwords for the `saas_migrator` and `saas_app` roles. Use the SQL in `packages/db/scripts/setup-roles.sql` as a reference, but **do not run that file unmodified**: its passwords are local Docker/CI samples. Substitute the two managed secrets in a temporary copy or execute the role statements in Supabase SQL Editor. Preserve `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, application table ownership, limited schema grants, runtime grants, and default privileges. Keep Supabase's `public` schema owner unchanged.
3. Build the connection strings from the Waves Supabase Connect panel. Prefer the session pooler for migration operations and the provider-recommended pooled connection for Vercel runtime. Keep passwords URL-encoded.

## 2. Verify the reviewed schema

The production schema and all five reviewed Prisma migration effects are already present, but Prisma's migration-history table is absent. After enabling the restricted migrator login, reconcile every existing migration without running its SQL again:

```powershell
pnpm --filter @school-saas/db exec prisma migrate resolve --applied 20261130150000_initial
pnpm --filter @school-saas/db exec prisma migrate resolve --applied 20261207044754_refine_tenant_rls_initplan
pnpm --filter @school-saas/db exec prisma migrate resolve --applied 20261207120000_optimize_tenant_rls_context
pnpm --filter @school-saas/db exec prisma migrate resolve --applied 20261207130000_index_foreign_key_columns
pnpm --filter @school-saas/db exec prisma migrate resolve --applied 20261207150000_school_trial_subscription
pnpm --filter @school-saas/db exec prisma migrate status
```

Run these only after confirming the live schema still matches the migrations. Do not reapply their SQL or run `prisma migrate deploy` until the five entries show as applied. Do not apply `setup-rls.sql` or `setup-constraints.sql` again unless a reviewed change requires it. Never run the destructive `scripts/clean-reset-production.ts` or demo `packages/db/prisma/seed.ts` against this project.

Create the initial platform administrator only after the migration and RLS checks pass. Set `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` in a secure one-time shell environment before running `scripts/bootstrap-superadmin.ts`; do not use the script's generated-password mode because it prints that password to stdout.

## 3. Vercel project

The dedicated `school-saas` and `school-saas-api` projects already exist in Waves Vercel team `waves-tech-dev-ops`. The existing Waves Chrome session can inspect those project dashboards. The Vercel MCP connector returns 403, and its consent-link action returns 404; the local global CLI belongs to a different account. Do not select or modify `waves-platform`, use this checkout's stale `.vercel` directory, or run deploy commands through the personal CLI.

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
