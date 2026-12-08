# Security audit report

**Date:** 2026-12-08  
**Status:** PARTIAL PASS — local checks pass; production is not secure enough to release.

## Passed locally

- Full local verification passed database RLS/compliance, API authorization, role and tenant isolation, desktop storage, and browser IDOR checks using disposable data.
- School-domain input validation rejects malformed and reserved hostnames; Vercel credentials are used server-side, not in `NEXT_PUBLIC_` settings.
- No production test data was created and no unrelated personal account or project was used.

## Not verified or failed

- No production sign-in or live cross-school check was possible; health checks were HTTP 500.
- GitHub CI run #35 had an attendance race that returned HTTP 500. The endpoint now avoids overwrites, verifies exact idempotent retries, returns 409 on conflicting writes, and retries transient transaction conflicts. Full local verification and the remote CI database/API job passed; the Windows job was still running at last check.
- Adjacent review found a fee-collection race. The local fix adds invoice row locking, a tenant-scoped unique idempotency key, safe duplicate replay, and conflict responses when a key is reused for different payment details. New concurrent cashier tests passed in the full local suite; the migration and fix are not yet in the pushed commit or remote CI.
- School registration is transaction-based with unique domain/code constraints; conflicting duplicate registration can still surface as an error. Marks use a unique student/assessment upsert. Bulk student import upserts by admission number and may update a matching student. Inventory concurrency was not applicable; no inventory route was found in the API routes reviewed.
- Production database, auth, SMTP, and backup settings are incomplete. No production restore test exists.
- The previously exposed, never-expiring `Key09` token was revoked. A replacement project-only token expiring in 30 days was created and saved as the Production `VERCEL_TOKEN` secret. The secret value remains write-only; it was not printed.
- The internal Windows installer exists but is unsigned and has not been installed or launched. No independent release scan was performed.

## Result

Do not release until the CI race failure is fixed and rerun, production configuration is complete, and live health/security checks pass.
