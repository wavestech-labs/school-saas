# School ERP client handoff status

Updated 7 December 2026. This is a plain-language status for the first school release.

## What the first release is

- Staff use the School ERP from the Windows installer or the hosted website.
- School records stay in the online database. The desktop installer does not contain an offline copy.
- The Windows app starts with a small bundled connection screen. It checks that the website and database are ready before opening the hosted ERP. If they are unavailable, it shows a clear message and a retry button.
- Once the ERP is open, its online guard locks the screens if internet or server access is lost. No school records are saved offline.
- Main Admin can manually set a school's plan and switch its access between active and suspended. Automatic payment collection and automatic expiry are not implemented.

## Ready in the project

- Release branch: `codex/production-readiness`; latest committed source is `c5dfc3e` (`perf: align tenant RLS lookup with advisor`). The current checkout includes 42 Prisma foreign-key index definitions and their production-applied migration; full local release verification passed, and this change still needs review and commit.
- GitHub Actions run `47664872172` passed on earlier code commit `8429a09`. It includes code quality, full database/RLS/security/browser workflows, and a Windows installer package build using a reserved test address. The newer local application and installer-workflow commits, including `abdc88f`, have not been pushed or CI-verified; the test installer was not provided to the school.
- Waves Vercel checks passed for the branch deployments. They do not prove that production settings or the school's live address are configured.
- Full local `pnpm verify` passed on 7 December 2026 after adding the foreign-key index migration. It built all packages, applied all four Prisma migrations to a disposable database, ran database/RLS/security/API/client suites, audited forced RLS, exercised attendance load, completed encrypted backup/restore and tamper checks, and passed real-browser role and cross-tenant workflows. A separate no-database check confirms local liveness returns 200 while readiness returns 503. These checks do not validate production credentials, hosting settings, or a client PC.
- Live Waves Vercel check on 7 December: both dedicated projects show “No Environment Variables Added.” The `school-saas` production deployment is still on `main` at `fa80aa0` from 4 December. Its homepage and login page return HTTP 200, but `/api/health/live` and `/api/health/ready` return HTTP 500; runtime logs say Prisma received `undefined` for datasource `db`. The separate API project's `/api/health/live` also returns HTTP 500. Local commit `abdc88f` fixes liveness with missing configuration, but it is not deployed; production still requires managed settings, and readiness must return HTTP 200 before sign-in or client data use.
- The Rust dependency lockfile is now committed so the Windows app uses a pinned Rust dependency set.
- Waves staging schema is present and forced tenant RLS was verified. Staging still needs a restricted-role reconciliation and live app smoke check before it can serve as a production rehearsal.
- The production configuration gate was run locally and correctly failed because production settings were not supplied to that shell. It lists 24 missing/invalid checks covering `NODE_ENV`, `JWT_SECRET`, database URLs, web/API origins, SMTP, backup encryption, and the desktop website URL. This local result does not inspect Vercel's private environment settings.
- GitHub reports successful branch deployment checks for `Vercel – school-saas` and `Vercel – school-saas-api` on this commit. These are not proof of a production release or live production configuration.
- The Main Admin school-name field now displays typed text normally; the optional temporary password is masked while being entered.
- The Windows installer still needs the final HTTPS ERP address in GitHub secret `SCHOOL_SAAS_WEB_URL`. This checkout cannot currently read the private GitHub repository through the configured remote or GitHub connector, so the latest remote secret names and check runs were not independently verified this turn.
- Supabase's production advisor now reports no `auth_rls_initplan` warnings and no unindexed foreign keys. The 25 tenant RLS policies use the advisor-recommended scalar-subquery lookup. The 42 missing foreign-key indexes have been added in the working tree and applied to production; Prisma schema validation passed. Production has no school records yet, so the advisor reports 81 unused indexes (informational only at this stage). The latest performance-advisor check on 7 December 2026 showed only that unused-index notice.

## Must be completed before a client can use the live product

- [x] Create a dedicated Waves production Supabase project. Project: `school-saas-production`, region `ap-south-1`, ref `glnpzsbtjuyswwnpksmn`. The project was quoted at $0/month at creation. Do not use `school-saas-staging` for client data.
- [x] Apply the reviewed initial database schema and integrity constraints. The database contains 30 empty application tables.
- [x] Enable forced row-level security across all 30 application tables, verify all tenant tables are protected, remove direct table grants from Supabase `anon`, `authenticated`, and unused `service_role` API roles, and add explicit deny policies to five formerly unprotected tables. The web app has no direct Supabase client calls; it uses the server API.
- [ ] Reconcile Prisma migration tracking. The SQL schema exists, but Prisma's `_prisma_migrations` table does not; after restricted credentials are provisioned, mark the baseline migration as applied with Prisma and verify it before running future migrations.
- [ ] Enable the restricted production database logins and store their unique passwords in the Waves production secret manager. Role shells exist as `NOLOGIN`; no production passwords or application credentials are set.
- [ ] Confirm the client's website address and configure that exact HTTPS address in the Waves web projects.
- [ ] Correct the invalid production Prisma/database configuration in the Waves projects using managed secret values; retest both health routes. Do not copy secrets into chat or this repo.
- [x] Apply the tenant-RLS performance migrations and verify all 25 tenant policies retain tenant isolation, all 30 application tables still force RLS, and the `auth_rls_initplan` warnings are cleared.
- [x] Add indexes for the 42 foreign keys reported by the production advisor; verify all 70 production foreign keys now have a supporting index.
- [ ] Enter production database, login, email, and backup settings in the Waves-owned secret manager and Vercel projects. The existing Waves Chrome session can open team `waves-tech-dev-ops` and lists `school-saas` and `school-saas-api`; the Vercel MCP connector remains unauthorized for that team, and the local Vercel CLI is on a personal account. No production values were configured.
- [ ] Configure offsite encrypted backup storage, retention, monitoring, and a successful restore rehearsal.
- [ ] Perform a live sign-in and principal/management workflow check against the production site.
- [ ] Add GitHub secret `SCHOOL_SAAS_WEB_URL` after the website address is final, build the Windows installer, and confirm the connection screen, retry button, and hosted ERP launch on a supported Windows PC.
- [x] Guard the manual installer workflow so it rejects an empty, non-HTTPS, non-origin, local, or reserved example website URL before building.
- [ ] Sign the Windows installer with an Authenticode certificate before broad distribution, or explicitly accept an unsigned pilot installer.
- [ ] Agree the manual plan, price, billing period, renewal date, suspension/grace rule, and support contact with the school. If automatic payment or expiry is required, that feature must be built and tested first.
- [ ] Merge/release the reviewed commit through the Waves production process. No production deployment or merge has been performed from this checkout.

## Access note

The Supabase connector shows the dedicated Waves Technologies project `school-saas-production`, separate from `school-saas-staging` and `waves-platform`. The Chrome session is signed into Vercel team `waves-tech-dev-ops` and lists the dedicated school projects. The Vercel MCP connector still returns 403 for that team, and its consent-link action returns 404 even with the team ID; the local CLI is authenticated to a personal account. No personal Vercel project was changed. Use the existing Waves Chrome session for project work and do not change shared/default account settings. Production settings remain unconfigured because the school URL and managed credentials are not available. A live database check shows the `postgres` role has a Supabase-granted `saas_migrator` membership with admin option enabled but `SET` and inheritance disabled; this is platform-granted, not a temporary grant created by the index migration.

Use HTTPS for the ERP website. Plain HTTP does not protect sign-in details or school data and will appear insecure in modern browsers.

See [Waves staging deployment](WAVES_STAGING_DEPLOYMENT.md) and [operations runbook](OPERATIONS_RUNBOOK.md) for the operator steps. Never put credentials in this document or in chat.
