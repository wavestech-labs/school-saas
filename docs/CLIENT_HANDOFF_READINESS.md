# School ERP client handoff status

Updated 7 December 2026. This is a plain-language status for the first school release.

## What the first release is

- Staff use the School ERP from the Windows installer or the hosted website.
- School records stay in the online database. The desktop installer does not contain an offline copy.
- The Windows app starts with a small bundled connection screen. It checks that the website and database are ready before opening the hosted ERP. If they are unavailable, it shows a clear message and a retry button.
- Once the ERP is open, its online guard locks the screens if internet or server access is lost. No school records are saved offline.
- Main Admin can set a school's plan, grant a 15-day trial, set a paid-through date, and switch access between active and suspended. Trial and paid-through dates are enforced by the API. Automatic payment collection and renewal reminders are not implemented.

## Ready in the project

- Release branch: `codex/production-readiness`; the latest database code change is `8f4f2f8` (`perf: index production foreign keys`). The 42 Prisma foreign-key index definitions and production-applied index migration are committed. The latest pushed commit is `0e2d81a`; its Waves Vercel preview is Ready.
- GitHub Actions run `47804112673` passed all three jobs on 7 December 2026: database/RLS/security/browser checks, code quality/type checks, and the Windows installer package build. The health-route fix currently being prepared has its focused web tests and Next.js production build passing locally; it has not been pushed yet.
- Waves Vercel checks passed for the branch deployments. They do not prove that production settings or the school's live address are configured.
- Fresh local `pnpm verify` passed on 7 December 2026. It built all packages, applied all five Prisma migrations to a disposable database, passed package and browser workflows, checked forced RLS, processed 1,400 attendance records with zero errors (p95 266 ms), completed encrypted backup/restore and tamper checks, and passed role and cross-school browser checks. This does not validate production credentials, hosting settings, or a client PC.
- Fresh `pnpm audit` and `pnpm audit --prod` checks on 7 December 2026 reported no known dependency vulnerabilities.
- A Windows 11 Pro test verified the connection screen and “Try again” behavior using the reserved `https://school-saas.invalid` address. The installer was rebuilt on 7 December with `https://wavesedu.vercel.app` (2.81 MiB). It is unsigned, and its ERP launch has not been checked because the live health checks fail. Do not give it to the school yet.
- The latest Waves preview (`0e2d81a`) is Ready as a build, but its readiness check returns HTTP 500 because `JWT_SECRET` is missing. Production still runs `main` commit `fa80aa0`; no Production release was made. Production logs show `DATABASE_URL` is missing. The `school-saas` Production project now has the non-secret values `CORS_ORIGINS=https://wavesedu.vercel.app`, `NEXT_PUBLIC_API_URL=/api`, and `WEB_APP_URL=https://wavesedu.vercel.app`; a new Production deployment is needed after all required secrets are configured. The separate `school-saas-api` project has no environment variables; the first release uses the same-site `/api` route in `school-saas`. Do not use the live site for school data until both health routes return HTTP 200.
- The local API wrapper now serves `/api/health/live` without starting the database-backed app and turns startup failures on `/api/health/ready` into HTTP 503. Focused tests and the Next.js production build pass. This fix is only local and has not reached Vercel.
- The Rust dependency lockfile is now committed so the Windows app uses a pinned Rust dependency set.
- Waves staging schema is present and forced tenant RLS was verified. Staging still needs a restricted-role reconciliation and live app smoke check before it can serve as a production rehearsal.
- The production configuration gate was run locally and correctly failed because production settings were not supplied to that shell. It lists 24 missing/invalid checks covering `NODE_ENV`, `JWT_SECRET`, database URLs, web/API origins, SMTP, backup encryption, and the desktop website URL. This local result does not inspect Vercel's private environment settings.
- GitHub reports successful branch deployment checks for `Vercel – school-saas` and `Vercel – school-saas-api` on this commit. These are not proof of a production release or live production configuration.
- The Main Admin school-name field now displays typed text normally; the optional temporary password is masked while being entered.
- Main Admin now has a school price calculator. It starts with 1,000 students, ₹5 per student per month, and a 15-day trial. The owner can change the student count, rate, monthly/yearly billing, setup/custom work fee, discount, tax, trial length, and offer notes. It prepares WhatsApp and email drafts; the owner reviews and sends them. New school accounts receive a 15-day trial by default, access is blocked after the trial or paid-through date, and Main Admin can set a paid-through date. Automatic payments and renewal reminders are not built.
- The owner selected `https://wavesedu.vercel.app`; it is assigned to the Waves web project and its HTTPS home page responds. The GitHub repository secret `SCHOOL_SAAS_WEB_URL` is now present in `wavestech-labs/school-saas`.
- The `school-saas` Production project has the three non-secret settings `CORS_ORIGINS`, `NEXT_PUBLIC_API_URL`, and `WEB_APP_URL`. A Production redeploy has not been started. The other Chrome profile was left untouched.
- The Waves production project is currently `ACTIVE_HEALTHY` on Postgres 17.12. The current security and health advisors report no findings. Performance has no `auth_rls_initplan` warning and no unindexed foreign keys; 81 unused-index notices remain informational while production has no client workload. The 25 tenant RLS policies use the advisor-recommended scalar-subquery lookup, and all 42 foreign-key indexes are committed and applied.

## Must be completed before a client can use the live product

- [x] Create a dedicated Waves production Supabase project. Project: `school-saas-production`, region `ap-south-1`, ref `glnpzsbtjuyswwnpksmn`. The project was quoted at $0/month at creation. Do not use `school-saas-staging` for client data.
- [x] Apply the reviewed initial database schema and integrity constraints. The database contains 30 empty application tables.
- [x] Enable forced row-level security across all 30 application tables, verify all tenant tables are protected, remove direct table grants from Supabase `anon`, `authenticated`, and unused `service_role` API roles, and add explicit deny policies to five formerly unprotected tables. The web app has no direct Supabase client calls; it uses the server API.
- [ ] Reconcile Prisma migration tracking. The production schema now includes all five reviewed migrations, including the trial columns and indexes, but Prisma's `_prisma_migrations` table is absent. After a restricted migrator login is enabled, mark the five already-applied migrations as applied with `prisma migrate resolve` in timestamp order, then verify with `prisma migrate status`. Do not run the SQL migrations again.
- [ ] Enable the restricted production database logins and store their unique passwords in the Waves production secret manager. Role shells exist as `NOLOGIN`; no production passwords or application credentials are set.
- [x] Add `wavesedu.vercel.app` to the Waves `school-saas` Production project. Vercel showed “Valid Configuration,” and a direct HTTPS request to `/` returned HTTP 200.
- [ ] Configure the production database connection in the Waves projects using managed secret values; retest both health routes until they return HTTP 200. Do not copy secrets into chat or this repo.
- [x] Apply the tenant-RLS performance migrations and verify all 25 tenant policies retain tenant isolation, all 30 application tables still force RLS, and the `auth_rls_initplan` warnings are cleared.
- [x] Add indexes for the 42 foreign keys reported by the production advisor; verify all 70 production foreign keys now have a supporting index.
- [ ] Enter production database, login, email, and backup settings in the Waves-owned secret manager and Vercel projects. Three non-secret web settings are present; production secrets still need to be configured.
- [ ] Select and configure offsite encrypted backup storage, retention, monitoring, and a successful restore rehearsal. The production Supabase project is on the Free plan, which does not include automatic backups; no backup destination is selected. Supabase's paid Pro plan includes 7 days of scheduled backups, but that is not an offsite copy and would add cost.
- [ ] Perform a live sign-in and principal/management workflow check against the production site.
- [x] Set GitHub secret `SCHOOL_SAAS_WEB_URL` to the selected website address.
- [ ] Build the release installer after the live site is healthy, and verify hosted ERP launch on a school Windows PC.
  - [x] Built a local Windows installer using `https://wavesedu.vercel.app` (2.81 MiB). The address is in the compiled app.
  - [x] Confirmed the installer is unsigned. Do not give it to the school yet.
  - [ ] Verify the connection screen, retry button, and successful ERP launch on the school's Windows PC after the live health checks pass.
- [x] Guard the manual installer workflow so it rejects an empty, non-HTTPS, non-origin, local, or reserved example website URL before building.
- [ ] Sign the Windows installer with an Authenticode certificate before broad distribution, or explicitly accept an unsigned pilot installer. This build PC has no valid code-signing certificate with a private key in its current-user or machine certificate stores, and `signtool.exe` is not installed.
- [ ] Agree the manual plan, price, billing period, renewal date, suspension/grace rule, and support contact with the school. If automatic payment or expiry is required, that feature must be built and tested first.
- [ ] Merge/release the reviewed commit through the Waves production process. No production deployment or merge has been performed from this checkout.

## Details needed from the school or release owner

- The selected `https://wavesedu.vercel.app` is assigned to the Waves web project. The home page returns HTTP 200, but `/api/health/live` and `/api/health/ready` return HTTP 500.
- The email sending account and SMTP settings (host, port, username, sender address). Put the password directly into the Waves secret settings; do not send it in chat.
- The offsite backup provider and storage location, the number of days to keep backups, and who should receive backup alerts. Storage access keys and encryption passwords belong in the secret manager.
- The agreed subscription fee, billing period, first renewal date, grace period before suspension, and support contact.
- An Authenticode signing certificate with its private key is not installed on this build PC. Provide one through the approved signing process, or approve an unsigned pilot installer.
- A school Windows PC and temporary principal and management sign-in accounts for the live workflow check.
- Fix local Git access to the Waves repository `wavestech-labs/school-saas`. The Waves Chrome profile can open it, but `git ls-remote` from this checkout returns “Repository not found”; the current local branch is 27 commits ahead of its cached GitHub branch and cannot be pushed or released yet.

## Access note

The dedicated Waves Technologies Supabase project is `school-saas-production`, separate from `school-saas-staging` and `waves-platform`. The dashboard shows the database as Healthy, on the Free plan, with “Last backup: No backups.” A live check shows 30 application tables, all with forced RLS, and the trial/subscription columns and indexes are present. Prisma's `_prisma_migrations` table is absent, and both restricted app roles remain `NOLOGIN`. The trial update was applied through the Supabase migration tool after a temporary `SET ROLE` grant; I removed that temporary grant and verified none remains. GitHub confirms `SCHOOL_SAAS_WEB_URL` is present. Vercel Production has `CORS_ORIGINS`, `NEXT_PUBLIC_API_URL`, and `WEB_APP_URL`; database, login, JWT, email, and backup secrets are not set. A branch preview at commit `0e2d81a` is Ready as a build, but its health route fails because `JWT_SECRET` is missing. All three GitHub CI jobs passed on that commit. Production still runs `main` commit `fa80aa0`; no Production release was made. The home page responds over HTTPS, while Production health routes return HTTP 500 because `DATABASE_URL` is missing. No merge or Production release has been performed.

Use HTTPS for the ERP website. Plain HTTP does not protect sign-in details or school data and will appear insecure in modern browsers.

See [Waves staging deployment](WAVES_STAGING_DEPLOYMENT.md) and [operations runbook](OPERATIONS_RUNBOOK.md) for the operator steps. Never put credentials in this document or in chat.
