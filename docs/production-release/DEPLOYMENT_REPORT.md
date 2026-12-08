# Deployment report

**Date:** 2026-12-08
**Status:** NO PRODUCTION DEPLOYMENT

## Verified

- Waves repository: `wavestech-labs/school-saas`; branch: `codex/production-readiness`.
- Commit `2f11990` was pushed to `codex/production-readiness` with the attendance fix. It was not merged to `main`.
- GitHub Actions run `48080741078` for that commit was in progress at the latest check. Previous run `48015478490` failed the concurrency tests. No production deployment, migration, or rollback was performed.
- A second locally verified commit is being prepared for the cashier-payment concurrency fix; that code and migration still need to be pushed and checked by CI.
- GitHub repository secret `SCHOOL_SAAS_WEB_URL` exists by name. Its value is masked and cannot be verified from settings.
- The exposed Vercel token was revoked. A replacement project-only token expiring in 30 days is saved as the Waves `school-saas` Production `VERCEL_TOKEN` secret. Vercel requires a new deployment for the updated secret to take effect.
- Production health endpoints previously returned HTTP 500. No release smoke test can pass in this state.

## Release gate

The Waves Vercel team is on Hobby, which is for personal/non-commercial use; this commercial school SaaS cannot be released there under the current plan. Do not upgrade or purchase anything automatically. The app also lacks verified production settings and recovery. No deployment was attempted.

## Recovery

After commercial hosting, production configuration, recovery, and CI are ready, use the approved Waves release process and verify health, sign-in, database access, tenant routing, and rollback. No release was started from this checkout.
