# Production configuration report

**Date:** 2026-12-08  
**Status:** BLOCKED — production runtime is not configured or healthy.

## Verified

- Waves Vercel project: `school-saas`; production domain: `wavesedu.vercel.app`.
- Waves Supabase project: `school-saas-production` (`glnpzsbtjuyswwnpksmn`), Mumbai region.
- Vercel team is on Hobby; Supabase organization is on Free. No paid plan was purchased.
- Vercel Production environment lists `VERCEL_TOKEN` as a secret. It was updated with a new token restricted to `school-saas` and expiring in 30 days. Vercel confirms a new deployment is needed for the value to take effect; no deployment was started.
- GitHub repository secret `SCHOOL_SAAS_WEB_URL` exists by name. GitHub does not reveal its value, so its URL is unverified.
- The Waves token page shows a project-only 30-day replacement token. It also shows an older never-expiring token, but its row could not be loaded consistently, so I could not confirm whether it is the exposed token or verify revocation. Do not assume the exposed token was revoked. No token value was read.

## Missing or unverified

The production configuration verifier reports 24 issues. Missing or invalid settings include database connection strings for runtime and migrations, JWT/session configuration, SMTP, backup encryption configuration, and canonical application/API URLs. The GitHub web URL secret exists by name, but its hidden value is unverified. Do not generate production credentials locally and copy them into an unapproved store.

The Vercel runtime error's exact internal cause remains unknown. Waves dashboard/log access did not provide function logs; public health responses alone cannot identify the missing setting or startup failure.

## Changes and tests

- No production deployment, database mutation, or paid upgrade was performed. A replacement project-only token exists, but revocation of the exposed key is unconfirmed. No database, SMTP, or backup credentials were changed.
- The full local `pnpm verify` passed against disposable local resources; this does not prove production settings.
- Attendance, cashier, and subscription changes passed remote CI runs `48080741078`, `48083836329`, and `48088875790`. See `FUNCTIONAL_TESTING_REPORT.md`.
- Read-only health recheck on 2026-12-08: web `/api/health/live` and `/api/health/ready` returned HTTP 500 with empty responses; `school-saas-api-five.vercel.app/api/health/live` returned HTTP 500. No production data or credentials were sent.

## Remaining risks

Production web/API health checks previously returned HTTP 500. Password recovery, school provisioning, and backup jobs cannot be confirmed until required server settings are configured and a new deployment is verified.
