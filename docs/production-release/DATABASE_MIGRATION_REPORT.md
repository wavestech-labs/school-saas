# Database migration report

**Date:** 2026-12-08
**Status:** VERIFIED LOCALLY; NOT APPLIED TO PRODUCTION

## Production database

- Waves Supabase project `school-saas-production`, ref `glnpzsbtjuyswwnpksmn`, healthy, `ap-south-1`, PostgreSQL 17.12.
- Read-only checks found 0 schools and 0 users. `school_domains` does not exist yet. Restricted roles `saas_app` and `saas_migrator` exist.
- Recorded migrations end at `20261207103351 school_trial_subscription`.

## Migration reviewed

The pending migrations add school domains, fee-payment idempotency, and platform subscription settings. They create needed constraints and forced RLS on server-only tables. The subscription migration adds monthly/yearly period, singleton platform pricing/trial/grace/contact settings, and revokes direct Supabase Data API grants.

The full local verification applied all Prisma migrations to a disposable database, restored 33 tables, and passed migration/RLS checks. Production has not been changed.

## Why production was not changed

The Waves Supabase organization is on the Free plan. Supabase recommends that Free projects export data and keep off-site backups; automatic daily database backups are documented for Pro, Team, and Enterprise plans. No off-site backup destination, retention policy, monitoring, or production restore rehearsal is configured. A local disposable-database restore test is not a production backup.

## Safe next steps

1. Configure an approved off-site backup destination, encryption key storage, retention, and a failure alert.
2. Export the production database and restore it into a separate disposable project/database; verify tables and row counts.
3. Review and apply the pending SQL through the Waves Supabase migration workflow only after recovery is verified.
4. Verify migration history, all new constraints and row-level security, and unchanged school/user counts.

Supabase backup plan details: [Database backups](https://supabase.com/docs/guides/platform/backups).
