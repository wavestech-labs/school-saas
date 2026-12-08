# Database readiness report

**Date:** 2026-12-08  
**Status:** BLOCKED — do not run a production migration yet.

## Evidence

- Project: Waves Supabase `school-saas-production`, ref `glnpzsbtjuyswwnpksmn`, region `ap-south-1`, PostgreSQL 17.12, Free plan.
- Read-only checks showed zero rows in `schools` and `users`; `school_domains` is absent. Existing roles `saas_app` and `saas_migrator` exist.
- Migration history ends at `20261207103351 school_trial_subscription`. The local `20261208100000_school_domains` migration has been applied only to a disposable local database.
- Production dashboard showed no backup. No production DB credentials were added to Vercel in this task.

## Tests and changes

- Local full verification applied migrations to a disposable database and passed migration/RLS checks (30 tables, 25 tenant tables with forced RLS, as recorded by the verification run).
- No production migration or dummy data was created. No production DB settings were changed.

## Required before production writes

1. Configure and verify encrypted off-site backup and restore rehearsal.
2. Obtain production connection settings from the approved Waves secret store.
3. Review the exact migration against production schema and apply it through the approved release path.
4. Verify migration history, constraints, policies, and unchanged production row counts.
