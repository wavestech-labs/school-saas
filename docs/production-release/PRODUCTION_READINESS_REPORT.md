# Production readiness report

**Date:** 2026-12-08
**Status:** **NOT READY FOR SCHOOL USE**

## Completed in this task

- Fixed attendance writes to be idempotent and cashier payments to lock invoices and reject duplicate/overpay races. Commits `2f11990` and `517c851` are pushed; their GitHub CI runs `48080741078` and `48083836329` both passed all three jobs.
- Added configurable Main Admin plan prices, monthly/yearly renewal, default trial and grace days, support contacts, manual trial extension, and subscription history. Commit `098b32e` is pushed; CI run `48088875790` passed all three jobs.
- Latest local `pnpm verify` passed on a disposable database: 63/63 API tests, full build, RLS/security/browser checks, encrypted backup restore and tamper checks, and 200 attendance batches with 1,400 persisted rows and 0 errors (178 ms p95).
- A project-only 30-day Waves Vercel token is present in the project settings. The token page currently shows an older never-expiring token, but its rows failed to load consistently; I could not verify whether it is the exposed token or confirm its revocation. Do not assume it was revoked.
- Installed and launched the unsigned internal Windows installer on this PC after approval. The app showed the expected unavailable-service screen, and the retry button kept that screen visible. No credentials or school data were used; see `WINDOWS_INSTALLER_REPORT.md`.
- Confirmed the Supabase production dashboard is Healthy, on Free with Nano compute, and shows no backups. The dashboard lists `school_trial_subscription` as the last migration; the school-domain migration remains unconfirmed in production.
- Updated existing production-release reports with test and configuration results. `research_notes/` was preserved and excluded from the commit.

## Release blockers

1. **Hosting:** Vercel is Hobby, which does not allow commercial use. No purchase or migration was made.
2. **Recovery:** Supabase shows no backup. There is no verified off-site encrypted copy, retention/alerting, or production-derived restore drill.
3. **Runtime:** The production config checker reports 24 missing or invalid settings; the public health endpoints previously returned HTTP 500. No production database credentials were entered.
4. **Database:** The production migration state needs confirmation and the school-domain migration is not shown as applied. Do not migrate until backup and restore are verified.
5. **Email:** No verified sender/provider or live recovery-email test.
6. **CI:** CI passed for attendance, cashier concurrency, and subscription changes (`2f11990`, `517c851`, `098b32e`).
7. **Windows:** Installer is unsigned and internal only. It has not been installed or tested against an isolated healthy service.
8. **Credentials:** Revocation of the exposed Vercel token is not confirmed; an older never-expiring token remains in the Waves token list.
9. **Subscriptions:** Controls are implemented and locally tested. Prices, legal terms, grace/renewal policy, and support details remain unset; automatic payments and billing reminders are absent. Production migration is not applied.
10. **Live client workflow:** No live school sign-in, onboarding, domain/SSL, or production tenant-isolation check has passed.

## Cost and hosting recommendation

- Current actual recurring infrastructure cost: **$0/month** (Vercel Hobby + Supabase Free); this is not eligible/reliable for a paid school SaaS.
- Least-change production path: Vercel Pro at $20/month plus Supabase Pro at $25/month, approximately **$45/month before taxes and usage overages**. No upgrade was purchased.
- Cloudflare Workers Paid plus Supabase Pro has a lower advertised base of about **$30/month**, but no compatibility proof of concept was built. The Next.js/Fastify/Prisma app and preferred `*.vercel.app` school-domain model remain unverified there.

## Decisions still needed

- Approve a commercial hosting budget/plan and an approved off-site backup destination.
- Provide/verify the sender domain and permitted email service.
- Set actual subscription prices, grace and renewal terms, support contact, and any legal terms before activation.
- Identify and revoke the exposed old Vercel token after confirming its row; retain the project-only 30-day token.
- Confirm the approved commercial hosting and off-site backup plan, and provide the email sender and commercial terms before activating billing.
- The unsigned installer remains internal only; do not distribute it to a school.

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
