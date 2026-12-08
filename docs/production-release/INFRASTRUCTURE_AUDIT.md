# Infrastructure audit

**Date:** 2026-12-08
**Status:** NOT READY FOR SCHOOL USE

## What is connected

- Git repository: `wavestech-labs/school-saas` (`origin`). This checkout is on `codex/production-readiness`; attendance, cashier concurrency, and subscription changes are pushed in `2f11990`, `517c851`, and `098b32e`. CI runs `48080741078`, `48083836329`, and `48088875790` passed all three jobs.
- Vercel team: `WavesTech-DevOps`, Hobby plan. The project page showed `school-saas` (web/admin app, project ID `prj_ICMOEuy7ElPlBKYsqeHO5IuWlBMP`) and `school-saas-api` (API project, project ID `prj_XSiZeRCDtglBUM91W3gDA9oF9ztv`). The `school-saas` project serves `wavesedu.vercel.app`.
- Supabase organization: `Waves Technologies`, Free plan. Production project: `school-saas-production`, ref `glnpzsbtjuyswwnpksmn`, region `ap-south-1`, PostgreSQL 17.12, status `ACTIVE_HEALTHY`.
- `school-saas-staging` and `waves-platform` were not used or changed.

## Data and health evidence

- Earlier read-only production SQL returned 0 rows in `schools` and 0 rows in `users`; current row counts have not been rechecked. The dashboard currently lists `school_trial_subscription` as the last migration; production school-domain migration remains unconfirmed.
- Public health checks on `https://wavesedu.vercel.app/api/health/live` and `/api/health/ready` returned HTTP 500 again on 2026-12-08. The API project's `/api/health/live` and `/api/health/ready` had previously returned HTTP 500 (`FUNCTION_INVOCATION_FAILED`).
- Vercel Production showed deployments from `main`, commit `fa80aa0...`, marked Ready in the dashboard. A Ready build is not evidence that its runtime can connect to the database.

## Plans and costs

- Vercel is on Hobby; no upgrade or purchase was made. Hobby allows 50 domains per project according to [Vercel limits](https://vercel.com/docs/limits).
- Supabase organization is Free, project status Healthy, with Nano compute. The dashboard shows no backup. No project, branch, add-on, or paid backup service was created.
- Subscription defaults are now implemented in code, but their migration is not applied to production. Existing subscription pricing remains unset and payment collection is inactive.
- Supabase says Free projects should export data and keep off-site backups; automated daily backups are included on Pro, Team, and Enterprise plans, not Free: [Supabase database backups](https://supabase.com/docs/guides/platform/backups).
- Actual current recurring cost is **$0/month**, which is not an eligible or reliable setup for a commercial school SaaS.
- Least-change production estimate: Vercel Pro ($20/month) + Supabase Pro ($25/month) = about **$45/month** before tax or usage overages. Vercel Hobby is limited to personal/non-commercial use: [Vercel pricing](https://vercel.com/pricing), [Vercel fair-use rules](https://vercel.com/docs/limits/fair-use-guidelines). Supabase Pro includes daily database backups with 7-day retention: [Supabase pricing](https://supabase.com/pricing).
- Cloudflare Workers Paid + Supabase Pro is about **$30/month base** ($5 + $25) before tax/overages, but no compatibility POC was built. Workers Free allows 100,000 requests/day and 10 ms CPU; this app has not passed a POC: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/).
- Recommend Vercel Pro + Supabase Pro for a first commercial release if the owner approves the ~$45/month base. Keep Cloudflare as a later savings project after a working POC. Do not upgrade or migrate without approval.

## Recovery instructions

1. Do not apply the production migration until a verified production backup exists.
2. Configure an approved off-site encrypted backup destination and retention schedule without upgrading the plan unless separately approved.
3. Re-run a restore rehearsal against a disposable database and retain its result.
4. If a later deployment fails, roll back the Vercel deployment to the last known-good production deployment. Do not restore over the live database to fix an application-only failure.
