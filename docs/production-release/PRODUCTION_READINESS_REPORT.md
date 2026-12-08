# Production readiness report

**Date:** 2026-12-08
**Final status:** **NOT READY FOR A SCHOOL**

## Completed

- Verified the correct Waves GitHub, Vercel, and Supabase resources without using or changing personal accounts, `school-saas-staging`, or `waves-platform`.
- Confirmed the production Supabase project, its Free plan, and its empty school/user tables. No production data was changed.
- Confirmed Vercel Hobby plan, production project/domain, Vercel token secret name, and GitHub `SCHOOL_SAAS_WEB_URL` secret name. Secret values remain hidden; token identity and website value cannot be verified.
- Local full `pnpm verify` passed against disposable resources, including build, security/RLS, local backup/restore, and browser workflows.
- Fixed attendance race handling: exact retries now succeed without rewriting data; changed or conflicting submissions receive 409; transient serialization/deadlock errors receive bounded retries and a 503 if still busy.
- Latest local full verification passed all 61 API tests, RLS/security and browser suites, an encrypted restore/tamper drill, and 200 attendance batches with 1,400 persisted rows, zero errors, and 356 ms p95 latency.
- Revoked the exposed never-expiring Vercel token. Created a new `school-saas` project-only token expiring in 30 days and saved it as the Production `VERCEL_TOKEN` secret. Vercel says a new deployment is required for it to take effect; no deployment was started.
- Reviewed existing school-domain and subscription code. The code supports one shared project, school hostnames, address suggestions, and a 15-day default trial.
- Wrote the requested detailed reports in this folder.

## Blocks release

1. Vercel team is Hobby and is not eligible for this commercial SaaS use. No upgrade/purchase was made.
2. Supabase is Free; dashboard showed no backups. There is no off-site encrypted backup, retention, alerting, or production restore rehearsal.
3. Production runtime has incomplete settings; the config verifier reports 24 issues. Live production health previously returned HTTP 500.
4. The production school-domain migration is not applied and cannot safely be applied before recovery is ready.
5. No verified SMTP sender/provider or successful production email test.
6. Latest GitHub CI run #35 failed the attendance concurrency test with HTTP 500. The fix passes locally; a new remote CI run is pending push.
7. No Windows installer artifact was generated, installed, or launch-tested. No signed installer exists.
8. Billing lacks configured prices, grace periods, renewals, payment history, billing notifications, and support contact. No commercial terms were invented.
9. No live production sign-in, school registration, owner workflow, domain provisioning, SSL, or tenant-isolation test was completed.

## Changes and safety

- No production deployment, merge, database write/migration, paid upgrade, purchase, or credential rotation was performed.
- No production dummy data was created.
- Existing untracked `research_notes/` was preserved.

## Required owner decisions

- Select hosting that permits commercial use and choose an approved place for production secrets/backups, without exposing credentials in chat.
- Provide/verify a sender domain and school email service if one is not already available.
- Approve price and billing/support terms before activating billing.
- Decide whether an unsigned installer is acceptable for a limited pilot; do not distribute it broadly without signing.

## Evidence

- [Configuration](PRODUCTION_CONFIGURATION_REPORT.md)
- [Database](DATABASE_READINESS_REPORT.md)
- [Backup and restore](BACKUP_AND_RESTORE_REPORT.md)
- [Email](EMAIL_VERIFICATION_REPORT.md)
- [Security](SECURITY_AUDIT_REPORT.md)
- [Functional tests](FUNCTIONAL_TESTING_REPORT.md)
- [Windows installer](WINDOWS_INSTALLER_REPORT.md)
- [Subscription](SUBSCRIPTION_READINESS_REPORT.md)
- [Deployment](DEPLOYMENT_REPORT.md)
