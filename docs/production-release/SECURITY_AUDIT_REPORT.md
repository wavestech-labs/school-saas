# Security audit report

**Date:** 2026-12-08  
**Status:** PARTIAL PASS — local checks pass; production is not secure enough to release.

## Passed locally

- Full local verification passed database RLS/compliance, API authorization, role and tenant isolation, desktop storage, and browser IDOR checks using disposable data.
- School-domain input validation rejects malformed and reserved hostnames; Vercel credentials are used server-side, not in `NEXT_PUBLIC_` settings.
- No production test data was created and no unrelated personal account or project was used.

## Not verified or failed

- No production sign-in or live cross-school check was possible; health checks were HTTP 500.
- Attendance race fix and fee-collection row-lock/idempotency fix are pushed. GitHub CI runs `48080741078` and `48083836329` passed all jobs, including Windows build, RLS, API, and browser checks.
- Subscription settings commit `098b32e` adds SaaS-admin-only routes and a server-only, forced-RLS settings table. Its local tests and remote CI run `48088875790` passed.
- School registration is transaction-based with unique domain/code constraints; conflicting duplicate registration can still surface as an error. Marks use a unique student/assessment upsert. Bulk student import upserts by admission number and may update a matching student. Inventory concurrency was not applicable; no inventory route was found in the API routes reviewed.
- Production database, auth, SMTP, and backup settings are incomplete. No production restore test exists.
- A project-only 30-day replacement token is present for the Waves `school-saas` project. The account also shows an older never-expiring token; the row failed to load, so whether it is the exposed token and whether revocation succeeded are unconfirmed. No token value was read.
- The internal Windows installer exists but is unsigned and has not been installed or launched. No independent release scan was performed.

## Result

Do not release until the CI race failure is fixed and rerun, production configuration is complete, and live health/security checks pass.
