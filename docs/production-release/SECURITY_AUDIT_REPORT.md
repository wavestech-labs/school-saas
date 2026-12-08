# Security audit report

**Date:** 2026-12-08  
**Status:** PARTIAL PASS — local checks pass; production is not secure enough to release.

## Passed locally

- Full local verification passed database RLS/compliance, API authorization, role and tenant isolation, desktop storage, and browser IDOR checks using disposable data.
- School-domain input validation rejects malformed and reserved hostnames; Vercel credentials are used server-side, not in `NEXT_PUBLIC_` settings.
- No production test data was created and no unrelated personal account or project was used.

## Not verified or failed

- No production sign-in or live cross-school check was possible; health checks were HTTP 500.
- GitHub CI run #35 had an attendance race that returned HTTP 500. The endpoint now avoids overwrites, verifies exact idempotent retries, returns 409 on conflicting writes, and retries transient transaction conflicts. Local concurrency tests and the full local verification passed; remote CI is pending push.
- Production database, auth, SMTP, and backup settings are incomplete. No production restore test exists.
- The previously exposed, never-expiring `Key09` token was revoked. A replacement project-only token expiring in 30 days was created and saved as the Production `VERCEL_TOKEN` secret. The secret value remains write-only; it was not printed.
- No independent vulnerability scan of a release installer was possible because no installer was produced.

## Result

Do not release until the CI race failure is fixed and rerun, production configuration is complete, and live health/security checks pass.
