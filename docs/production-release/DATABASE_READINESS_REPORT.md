# Database readiness report

**Date:** 2026-12-08  
**Status:** BLOCKED — do not run a production migration yet.

## Evidence

- Project: Waves Supabase `school-saas-production`, ref `glnpzsbtjuyswwnpksmn`, region `ap-south-1`, PostgreSQL 17.12, Free plan.
- Earlier read-only checks showed zero rows in `schools` and `users`; the current dashboard was not used to recheck row counts. Do not assume this still reflects the live table contents.
- The Supabase production overview currently shows `school_trial_subscription` as its last migration. It does not show the school-domain, fee-idempotency, or platform-subscription migrations. Local verification applied these only to disposable databases.
- Production dashboard shows Healthy status and no backups. No production DB credentials were added to Vercel in this task.

## Tests and changes

- Local full verification applied the current migrations, including school domains, fee-payment idempotency, and platform subscription settings, to a disposable database. It restored 33 tables and passed RLS/security checks. No production migration was applied.
- No production migration or dummy data was created. No production DB settings were changed.

## Required before production writes

1. Configure and verify encrypted off-site backup and restore rehearsal.
2. Obtain production connection settings from the approved Waves secret store.
3. Review the exact migration against production schema and apply it through the approved release path.
4. Verify migration history, constraints, policies, and unchanged production row counts.
