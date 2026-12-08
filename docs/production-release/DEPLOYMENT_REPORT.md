# Deployment report

**Date:** 2026-12-08
**Result:** NO PRODUCTION DEPLOYMENT

## Deployment state

- Current branch: `codex/production-readiness`.
- Commit `4111a81` (`feat: add shared school domain provisioning`) was pushed to the Waves GitHub remote on this preview branch using the Waves account.
- Vercel built preview commit `3daffee` on `codex/production-readiness` and marked it Ready at `school-saas-5zeadeuh4-waves-tech-dev-ops.vercel.app`. Its `/api/health/live` request returned HTML instead of the expected JSON health result, so preview runtime health remains unconfirmed.
- Waves production web/API deployments shown as Ready were built from `main` commit `fa80aa0...`.
- Production health URLs returned HTTP 500. No database migration was applied and no test school was created in production.
- No merge to `main`, production release, or rollback was performed.

## Why release stopped

1. Production Vercel runtime settings are incomplete; the production configuration verifier reports 24 issues.
2. Both deployed health routes return HTTP 500.
3. There is no verified off-site backup or restore rehearsal for the production database.
4. The new domain provisioning integration has only been simulated in local tests, not exercised against Vercel.
5. The production browser flow cannot run until health, database access, and an authorized Admin test account are ready.

## Recovery

After a future, reviewed release, use Vercel's project deployments page to promote the last known-good deployment if runtime checks fail. Keep the database migration additive and use a verified backup before any production schema write. Never restore a snapshot over live production without reviewing the exact restore point and its data-loss impact.
