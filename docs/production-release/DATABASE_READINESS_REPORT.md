# Database readiness report

**Date:** 2026-12-08  
**Status:** BLOCKED — do not run a production migration yet.

## Evidence

- Project: Waves Supabase `school-saas-production`, ref `glnpzsbtjuyswwnpksmn`, region `ap-south-1`, PostgreSQL 17.12, Free plan.
- Earlier read-only checks showed zero rows in `schools` and `users`; the current dashboard was not used to recheck row counts. Do not assume this still reflects the live table contents.
- The Supabase production overview currently shows `school_trial_subscription` as its last migration. It does not show the school-domain migration. Local CI applied `20261208100000_school_domains` only to a disposable database.
- Production dashboard shows Healthy status and no backups. No production DB credentials were added to Vercel in this task.

## Tests and changes

- Local full verification applied all seven migrations—including school domains and fee-payment idempotency—to a disposable database and passed migration/RLS checks (30 tables, 25 tenant tables with forced RLS). No production migration was applied.
- No production migration or dummy data was created. No production DB settings were changed.

## Required before production writes

1. Configure and verify encrypted off-site backup and restore rehearsal.
2. Obtain production connection settings from the approved Waves secret store.
3. Review the exact migration against production schema and apply it through the approved release path.
4. Verify migration history, constraints, policies, and unchanged production row counts.
