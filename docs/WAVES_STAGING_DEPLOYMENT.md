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
- Vercel School SaaS project: not created
- Local Vercel CLI: authenticated to a non-Waves account; do not use it for this checkout. The current `.vercel/project.json` is stale and points to a personal project.
- Vercel MCP connection: read-only team listing returned only the personal team; do not use that connection for this project.

Treat this Supabase project as staging only; do not point production data at it. The reviewed initial migration was applied transactionally in the Waves SQL Editor because the generated database password was unavailable. The SQL created the canonical Prisma migration-history row, schema constraints, and forced tenant RLS. A follow-up read-only query confirmed 30 application tables, all 25 expected forced-RLS tables, and one matching completed migration record. Reconcile this dashboard-applied state with the restricted migrator role before the next schema change.

## 1. Database credentials and roles

1. In the Waves Supabase dashboard, set a new database password for the `postgres` account. The previous generated password was not retained. Keep the new password in the Waves password manager; do not send it in chat.
2. Create unique, high-entropy passwords for the `saas_migrator` and `saas_app` roles. Use the SQL in `packages/db/scripts/setup-roles.sql` as a reference, but **do not run that file unmodified**: its passwords are local Docker/CI samples. Substitute the two managed secrets in a temporary copy or execute the role statements in Supabase SQL Editor. Preserve `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, the schema ownership, grants, and default privileges.
3. Build the connection strings from the Waves Supabase Connect panel. Prefer the session pooler for migration operations and the provider-recommended pooled connection for Vercel runtime. Keep passwords URL-encoded.

## 2. Verify the reviewed schema

The initial schema is already present. After setting up the restricted database roles and obtaining a secure migrator connection, confirm Prisma agrees with the existing migration history before applying any future migration:

```powershell
pnpm --filter @school-saas/db exec prisma migrate deploy
```

Do not reapply the initial migration. Run the RLS verifier and compare the migration checksum against `packages/db/prisma/migrations/20261130150000_initial/migration.sql`. Do not apply `setup-rls.sql` or `setup-constraints.sql` again unless a reviewed change requires it. Never run the destructive `scripts/clean-reset-production.ts` or demo `packages/db/prisma/seed.ts` against this project.

Create the initial platform administrator only after the migration and RLS checks pass. Set `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` in a secure one-time shell environment before running `scripts/bootstrap-superadmin.ts`; do not use the script's generated-password mode because it prints that password to stdout.

## 3. Vercel project

Create a new `school-saas` project in the Waves Vercel team from the sanitized monorepo source package. Do not select or modify `waves-platform`. The local global Vercel login belongs to a different account; do not run project commands against it. When the Waves session is available, either use its authenticated browser workflow or a Waves-scoped token with an isolated CLI config directory (`vercel --global-config <task-only-dir> --token <Waves-token>`). Verify `vercel whoami --format json` and the team scope before creating or linking anything. The project link must live in the sanitized staging copy, never in this checkout's stale `.vercel` directory.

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
- `VITE_API_URL` and `EXPO_PUBLIC_API_URL` set to the deployed HTTPS API origin if those clients are released
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `WEB_APP_URL`
- `BACKUP_PASSPHRASE` (unique managed value, at least 20 characters)

Do not add `.env`, `.env.*`, `.vercel`, `node_modules`, backups, or local database files to an upload. The prepared source package excludes them.

School alerts dispatched without a phone number are stored in the tenant-scoped PostgreSQL in-app notification feed. Phone-based SMS is not configured; those requests return a clear 503 response and are not reported as delivered.

## 4. Release checks

After configuring the database and Vercel secrets:

1. Run the production-config gate without printing secrets.
2. Confirm `/api/health/live` returns HTTP 200 and `/api/health/ready` returns HTTP 200 with the database ready.
3. Create the initial administrator using the one-time bootstrap procedure; sign in through the Waves live URL and verify account access.
4. Run role-specific smoke flows, tenant-isolation checks, password-reset email delivery, and a backup/restore rehearsal against staging.
5. Review the verified URL and deployment status before promoting or sharing the link.

The project is not launch-ready until the database, SMTP, backup, and live deployment checks above have passed.
