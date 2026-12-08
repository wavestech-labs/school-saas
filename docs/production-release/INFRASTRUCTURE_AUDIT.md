# Infrastructure audit

**Date:** 2026-12-08
**Status:** NOT READY FOR SCHOOL USE

## What is connected

- Git repository: `wavestech-labs/school-saas` (`origin`). This checkout is on `codex/production-readiness` at `d7422b65267e4d2aa1f459f8b894b040e257705d` before the current local changes are committed.
- Vercel team: `WavesTech-DevOps`, Hobby plan. The project page showed `school-saas` (web/admin app, project ID `prj_ICMOEuy7ElPlBKYsqeHO5IuWlBMP`) and `school-saas-api` (API project, project ID `prj_XSiZeRCDtglBUM91W3gDA9oF9ztv`). The `school-saas` project serves `wavesedu.vercel.app`.
- Supabase organization: `Waves Technologies`, Free plan. Production project: `school-saas-production`, ref `glnpzsbtjuyswwnpksmn`, region `ap-south-1`, PostgreSQL 17.12, status `ACTIVE_HEALTHY`.
- `school-saas-staging` and `waves-platform` were not used or changed.

## Data and health evidence

- Read-only production SQL returned 0 rows in `schools` and 0 rows in `users`. The `school_domains` table is absent. Roles `saas_app` and `saas_migrator` exist.
- Supabase migration history ends at `20261207103351 school_trial_subscription`. The school-domain migration is not applied.
- Public health checks on `https://wavesedu.vercel.app/api/health/live` and `/api/health/ready` returned HTTP 500. The API project's `/api/health/live` and `/api/health/ready` returned HTTP 500 (`FUNCTION_INVOCATION_FAILED`).
- Vercel Production showed deployments from `main`, commit `fa80aa0...`, marked Ready in the dashboard. A Ready build is not evidence that its runtime can connect to the database.

## Plans and costs

- Vercel is on Hobby; no upgrade or purchase was made. Hobby allows 50 domains per project according to [Vercel limits](https://vercel.com/docs/limits).
- Supabase organization is Free. No project, branch, add-on, or paid backup service was created.
- Supabase says Free projects should export data and keep off-site backups; automated daily backups are included on Pro, Team, and Enterprise plans, not Free: [Supabase database backups](https://supabase.com/docs/guides/platform/backups).

## Recovery instructions

1. Do not apply the production migration until a verified production backup exists.
2. Configure an approved off-site encrypted backup destination and retention schedule without upgrading the plan unless separately approved.
3. Re-run a restore rehearsal against a disposable database and retain its result.
4. If a later deployment fails, roll back the Vercel deployment to the last known-good production deployment. Do not restore over the live database to fix an application-only failure.
