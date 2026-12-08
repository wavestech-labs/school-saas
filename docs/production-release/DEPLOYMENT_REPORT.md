# Deployment report

**Date:** 2026-12-08
**Status:** NO PRODUCTION DEPLOYMENT

## Verified

- Waves repository: `wavestech-labs/school-saas`; branch: `codex/production-readiness`.
- No merge to `main`, production deployment, production migration, or rollback was performed.
- GitHub Actions shows latest run #35 failed: code quality/type check passed, Windows package check passed, database/RLS/integration job failed. Two concurrency test cases failed; see `FUNCTIONAL_TESTING_REPORT.md`.
- GitHub repository secret `SCHOOL_SAAS_WEB_URL` exists by name. Its value is masked and cannot be verified from settings.
- Vercel `VERCEL_TOKEN` production secret is present by name. The configured value's identity/scope is unverified; account metadata showed an approved project-scoped 30-day token and a separate never-expiring token.
- Production health endpoints previously returned HTTP 500. No release smoke test can pass in this state.

## Release gate

The Waves Vercel team is on Hobby, which is for personal/non-commercial use; this commercial school SaaS cannot be released there under the current plan. Do not upgrade or purchase anything automatically. The app also lacks verified production settings and recovery. No deployment was attempted.

## Recovery

After the owner selects commercially eligible hosting without an unapproved purchase, verifies secrets, configures and rehearses backups, and CI passes, release through the Waves workflow and verify health, sign-in, database access, tenant routing, and rollback.
