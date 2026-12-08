# Production configuration report

**Date:** 2026-12-08  
**Status:** BLOCKED — production runtime is not configured or healthy.

## Verified

- Waves Vercel project: `school-saas`; production domain: `wavesedu.vercel.app`.
- Waves Supabase project: `school-saas-production` (`glnpzsbtjuyswwnpksmn`), Mumbai region.
- Vercel team is on Hobby; Supabase organization is on Free. No paid plan was purchased.
- Vercel Production environment lists `VERCEL_TOKEN` as a secret. It was updated with a new token restricted to `school-saas` and expiring in 30 days. Vercel confirms a new deployment is needed for the value to take effect; no deployment was started.
- GitHub repository secret `SCHOOL_SAAS_WEB_URL` exists by name. GitHub does not reveal its value, so its URL is unverified.
- The exposed never-expiring token named `Key09` was revoked through the Waves Vercel account. A new project-only 30-day token was created and saved to the `school-saas` Production secret. Its value is masked and was not exposed. A domain API call has not been tested because the updated secret is not active until a deployment.

## Missing or unverified

The production configuration verifier reports 24 issues. Missing or invalid settings include database connection strings for runtime and migrations, JWT/session configuration, SMTP, backup encryption configuration, and canonical application/API URLs. The GitHub web URL secret exists by name, but its hidden value is unverified. Do not generate production credentials locally and copy them into an unapproved store.

## Changes and tests

- No production deployment, database mutation, or paid upgrade was performed. The exposed Vercel token was revoked and replaced; no database, SMTP, or backup credentials were changed.
- The full local `pnpm verify` passed against disposable local resources; this does not prove production settings.
- CI run #35 failed in two concurrency checks; the fix now passes the full local suite and is pending remote CI. See `FUNCTIONAL_TESTING_REPORT.md`.

## Remaining risks

Production web/API health checks previously returned HTTP 500. Password recovery, school provisioning, and backup jobs cannot be confirmed until required server settings are configured and a new deployment is verified.
