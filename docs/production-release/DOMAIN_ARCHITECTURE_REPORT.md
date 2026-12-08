# School domain architecture report

**Date:** 2026-12-08
**Status:** PARTLY IMPLEMENTED; LIVE PROVISIONING NOT VERIFIED

## Intended setup

One shared Vercel web project serves the platform and each school's tenant website. The API maps a requested school address to a school record in the shared database. A school does not need its own Vercel project.

## Code present in this checkout

- Main Admin form checks a requested address and displays alternatives.
- The API lowercases names, rejects malformed and reserved names, checks the local database and Vercel, then attaches the Vercel hostname and creates the school, domain, owner membership, and initial year in one database transaction.
- A database uniqueness rule prevents duplicate hostnames, including case variants.
- Login accepts the school hostname, maps it to a school, and rejects a hostname that conflicts with an explicitly selected school ID.
- Test mode simulates Vercel calls and never contacts the Waves account.

## Limits and gaps

- The Waves team is on Hobby. Vercel documents a limit of 50 domains per Hobby project. With one hostname per school, this design reaches that limit at about 50 school addresses. See [Vercel limits](https://vercel.com/docs/limits).
- The feature cannot be live-tested until the right production runtime has server-only Vercel API credentials and a working production deployment.
- Availability checks and domain attachment have not been tested against Waves Vercel. SSL readiness, retries, Vercel rate limits, recovery after a partial Vercel/DB failure, and a school-domain removal workflow remain unverified.
- A shared wildcard custom domain could reduce per-school domain entries, but requires an owned domain and a DNS/SSL setup. It was not created. Vercel's Enterprise-only custom deployment suffix is not part of this proposal.
- Full browser registration and school-specific login were not run against production; production contains no schools or users, and health endpoints fail.

## Recommendation

Keep one shared project. On Hobby, cap registrations at the available Vercel domain quota and show a clear message when the cap is reached. Before expanding beyond that cap, use an owned school subdomain domain with wildcard DNS/TLS or review a paid plan with the owner. Do not create one project per school.
