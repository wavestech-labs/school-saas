# Deployment report

**Date:** 2026-12-08
**Result:** NO PRODUCTION DEPLOYMENT

## Deployment state

- Current local branch: `codex/production-readiness`.
- Checkout HEAD before current work: `d7422b65267e4d2aa1f459f8b894b040e257705d`.
- Waves production web/API deployments shown as Ready were built from `main` commit `fa80aa0...`.
- Production health URLs returned HTTP 500. No database migration was applied and no test school was created in production.
- No commit was pushed, no merge was made, and no production release or rollback was performed.

## Why release stopped

1. Production Vercel runtime settings are incomplete; the production configuration verifier reports 24 issues.
2. Both deployed health routes return HTTP 500.
3. There is no verified off-site backup or restore rehearsal for the production database.
4. The new domain provisioning integration has only been simulated in local tests, not exercised against Vercel.
5. The production browser flow cannot run until health, database access, and an authorized Admin test account are ready.

## Recovery

After a future, reviewed release, use Vercel's project deployments page to promote the last known-good deployment if runtime checks fail. Keep the database migration additive and use a verified backup before any production schema write. Never restore a snapshot over live production without reviewing the exact restore point and its data-loss impact.
