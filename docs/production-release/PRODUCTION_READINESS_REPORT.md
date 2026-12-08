# Production readiness report

**Date:** 2026-12-08
**Status:** **NOT READY FOR SCHOOL USE**

## Completed in this task

- Fixed attendance inserts so identical retries are safe, changed submissions get HTTP 409, and database serialization/deadlock conflicts retry a bounded number of times.
- Pushed commit `2f11990` to `codex/production-readiness`. GitHub CI run `48080741078` is still running; no production merge or deployment was made.
- Full local `pnpm verify` passed against disposable databases: 63/63 API tests, build, RLS/security and browser role checks, encrypted backup/restore/tamper checks, and 200 attendance batches with 1,400 real rows, 0 errors, p95 341 ms.
- The cashier-payment fix uses row locking and a unique idempotency key. The migration and tests pass locally; the change is not yet in the pushed commit or remote CI.
- Replaced the exposed Vercel token with a project-only 30-day token in the Waves `school-saas` Production secret and revoked the exposed token. Vercel requires a new deployment before that secret is active.
- Built an unsigned internal Windows installer and recorded its SHA-256 in `WINDOWS_INSTALLER_REPORT.md`. It has not been installed or run.
- Confirmed the Supabase production dashboard is Healthy, on Free with Nano compute, and shows no backups. The dashboard lists `school_trial_subscription` as the last migration; the school-domain migration remains unconfirmed in production.
- Updated existing production-release reports with test and configuration results. `research_notes/` was preserved and excluded from the commit.

## Release blockers

1. **Hosting:** Vercel is Hobby, which does not allow commercial use. No purchase or migration was made.
2. **Recovery:** Supabase shows no backup. There is no verified off-site encrypted copy, retention/alerting, or production-derived restore drill.
3. **Runtime:** The production config checker reports 24 missing or invalid settings; the public health endpoints previously returned HTTP 500. No production database credentials were entered.
4. **Database:** The production migration state needs confirmation and the school-domain migration is not shown as applied. Do not migrate until backup and restore are verified.
5. **Email:** No verified sender/provider or live recovery-email test.
6. **CI:** New GitHub CI run `48080741078` was in progress at last check. Its result is still required.
7. **Windows:** Installer is unsigned and internal only. Installation and sign-in against an isolated healthy service are untested.
8. **Fee concurrency:** The local row-lock/idempotency fix and race tests pass, but this code has not yet been pushed or checked by remote CI. Do not process real payments until remote CI passes and migration is reviewed for production data.
9. **Subscriptions:** Trial and manual paid-through handling exist, and a quote calculator exists. Persistent pricing settings, grace periods, renewal/payment history, notifications, and support settings are incomplete.
10. **Live client workflow:** No live school sign-in, onboarding, domain/SSL, or production tenant-isolation check has passed.

## Cost and hosting recommendation

- Current actual recurring infrastructure cost: **$0/month** (Vercel Hobby + Supabase Free); this is not eligible/reliable for a paid school SaaS.
- Least-change production path: Vercel Pro at $20/month plus Supabase Pro at $25/month, approximately **$45/month before taxes and usage overages**. No upgrade was purchased.
- Cloudflare Workers Paid plus Supabase Pro has a lower advertised base of about **$30/month**, but requires a real compatibility proof of concept for this Next.js/Fastify/Prisma app and does not preserve the preferred `*.vercel.app` school-domain model. Do not migrate until that POC passes.

## Decisions still needed

- Approve a commercial hosting budget/plan and an approved off-site backup destination.
- Provide/verify the sender domain and permitted email service.
- Set actual subscription prices, grace and renewal terms, support contact, and any legal terms before activation.
- Confirm per-action approval to install and run the unsigned installer for internal testing; do not distribute it to a school.

## Detailed evidence

- [Production configuration](PRODUCTION_CONFIGURATION_REPORT.md)
- [Database readiness](DATABASE_READINESS_REPORT.md)
- [Backup and restore](BACKUP_AND_RESTORE_REPORT.md)
- [Email verification](EMAIL_VERIFICATION_REPORT.md)
- [Security audit](SECURITY_AUDIT_REPORT.md)
- [Functional testing](FUNCTIONAL_TESTING_REPORT.md)
- [Windows installer](WINDOWS_INSTALLER_REPORT.md)
- [Subscription readiness](SUBSCRIPTION_READINESS_REPORT.md)
- [Deployment status](DEPLOYMENT_REPORT.md)
