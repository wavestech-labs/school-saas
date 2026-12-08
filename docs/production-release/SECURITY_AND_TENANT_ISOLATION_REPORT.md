# Security and tenant isolation report

**Date:** 2026-12-08
**Status:** LOCAL TESTS PASS; PRODUCTION SETTINGS INCOMPLETE

## Checked

- The school-domain table uses forced row-level security and grants access through the restricted `saas_app` role. It removes direct Supabase API roles where present.
- School hostname uniqueness is case-insensitive and the database checks canonical lowercase Vercel hostnames and allowed provisioning statuses.
- The API rejects malformed/reserved school slugs and checks school membership during authentication.
- Local security and tenant-isolation suites passed, including cross-school reads/writes, forged tokens, role barriers, and IDOR attempts. The full local browser QA passed as well.
- Server-only Vercel credential names are not prefixed with `NEXT_PUBLIC_`.

## Remaining risk

- No live tenant workflow has been exercised because production health is failing and the database has no school records.
- The login form sends the hostname in the request body. Authentication still checks the user's tenant membership, but production host routing and browser-origin behavior need verification before enabling custom school domains.
- Vercel domain attachment, SSL readiness, concurrency recovery, and safe retry behavior have not been tested against the Waves project.
- Production secrets are not configured. Password reset email and backup recovery are unavailable until their settings are installed and verified.
