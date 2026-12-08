# Testing report

**Date:** 2026-12-08
**Result:** FULL LOCAL VERIFICATION PASSED; PRODUCTION CHECKS FAILED/BLOCKED

## Local disposable environment

`pnpm verify` passed on the latest checkout. It created and removed a uniquely named local database; it did not use Supabase production or create production sample data.

- All 8 workspace builds passed, including TypeScript checks and the Next.js production build.
- 61 API tests passed, including the new domain-slug validation tests.
- Contract, database RLS, desktop storage, mobile domain, and web admin test suites passed.
- Local migration deployment and forced-RLS audit passed.
- Concurrency load benchmark passed: 200 batches, 1,400 records, 0 errors; observed p95 latency 287 ms.
- Encrypted local backup, restore, ciphertext tampering, checksum tampering, and wrong-key checks passed.
- Local Chrome workflows passed for login, Admin, school dashboard, teacher attendance, cashier, parent portal, responsive layouts, and cross-tenant rejection.

## Checks that are not a production pass

- `pnpm lint` exits successfully, but the package lint scripts only run `echo lint ok`; a real linter is not configured.
- `pnpm verify:production-config` failed with 24 missing/invalid settings, including database, JWT, SMTP, backup, and URL settings.
- Production `/api/health/live` and `/api/health/ready` returned HTTP 500 on the web project and the separate API project.
- Production school registration, domain assignment, owner login, SSL, and tenant isolation could not be tested. No dummy production data was created.
