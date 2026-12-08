# Deployment report

**Date:** 2026-12-08
**Status:** NO PRODUCTION DEPLOYMENT

## Verified

- Waves repository: `wavestech-labs/school-saas`; branch: `codex/production-readiness`.
- Commits `2f11990` (attendance fix), `517c851` (cashier race fix), and `098b32e` (subscription settings) are pushed to `codex/production-readiness`; none is merged to `main`.
- GitHub runs `48080741078`, `48083836329`, and `48088875790` passed all three jobs. Run `48088875790` verified subscription commit `098b32e`, including the Windows installer build. Previous run `48015478490` failed concurrency tests.
- No production deployment, migration, or rollback was performed. Supabase migrations for cashier idempotency and platform subscription settings remain local/CI-only.
- GitHub repository secret `SCHOOL_SAAS_WEB_URL` exists by name. Its value is masked and cannot be verified from settings.
- A project-only 30-day token is visible for Waves `school-saas`. An older never-expiring token also appears; the page failed to load its row, so whether that is the exposed token and whether it was revoked are unconfirmed.
- Production health endpoints previously returned HTTP 500. No release smoke test can pass in this state.

## Release gate

The Waves Vercel team is on Hobby, which is for personal/non-commercial use; this commercial school SaaS cannot be released there under the current plan. Do not upgrade or purchase anything automatically. The app also lacks verified production settings and recovery. No deployment was attempted.

## Recovery

After commercial hosting, production configuration, recovery, and CI are ready, use the approved Waves release process and verify health, sign-in, database access, tenant routing, and rollback. No release was started from this checkout.
