# School ERP client handoff status

Updated 7 December 2026. This is a plain-language status for the first school release.

## What the first release is

- Staff use the School ERP from the Windows installer or the hosted website.
- School records stay in the online database. The desktop installer does not contain an offline copy.
- The Windows app starts with a small bundled connection screen. It checks that the website and database are ready before opening the hosted ERP. If they are unavailable, it shows a clear message and a retry button.
- Once the ERP is open, its online guard locks the screens if internet or server access is lost. No school records are saved offline.
- Main Admin can set a school's plan, grant a 15-day trial, set a paid-through date, and switch access between active and suspended. Trial and paid-through dates are enforced by the API. Automatic payment collection and renewal reminders are not implemented.

## Ready in the project

- Release branch: `codex/production-readiness`; latest code commit is `8f4f2f8` (`perf: index production foreign keys`), followed by local documentation-only commits. The 42 Prisma foreign-key index definitions and production-applied migration are committed; full local release verification passed. Git reports this branch ahead of its cached upstream reference; the configured private remote cannot currently be resolved, so review and release through Waves are still pending.
- GitHub Actions run `47664872172` passed on earlier code commit `8429a09`. It includes code quality, full database/RLS/security/browser workflows, and a Windows installer package build using a reserved test address. Newer local changes have not been pushed or CI-verified. The configured GitHub remote currently reports `Repository not found`.
- Waves Vercel checks passed for the branch deployments. They do not prove that production settings or the school's live address are configured.
- Full local `pnpm verify` passed on 7 December 2026 with the subscription-trial migration. It built all packages, applied all five Prisma migrations to a disposable database, passed the package and browser workflows, audited forced RLS, exercised attendance load (200 batches, zero errors, p95 316 ms), completed encrypted backup/restore and tamper checks, and passed real-browser role and cross-tenant workflows. A production-mode check with only the migration URL confirmed liveness returns HTTP 200 and readiness returns HTTP 503. These checks do not validate production credentials, hosting settings, or a client PC.
- Fresh `pnpm audit` and `pnpm audit --prod` checks on 7 December 2026 reported no known dependency vulnerabilities.
- A Windows 11 Pro local test build produced `SchoolSaaS_1.0.0_x64-setup.exe` (2.81 MiB). It uses the reserved `https://school-saas.invalid` address and is unsigned. Running the built app showed the offline block screen; clicking “Try again” retried and kept the app blocked. This verifies the connection screen and retry behavior only. The production ERP launch was not testable, and this installer must not be given to the school.
- The Waves Vercel `school-saas` project has `wavesedu.vercel.app` assigned to Production; Vercel displayed “Valid Configuration.” Direct HTTPS checks return HTTP 200 for `/` but HTTP 500 for both `/api/health/live` and `/api/health/ready`. The Vercel page in the Waves Chrome window says “No Environment Variables Added.” The Vercel connector is not authorized for the Waves team, and Chrome control is not connected to the Waves profile, so settings could not be changed. Do not use this deployment for school data; readiness must return HTTP 200 before sign-in or client data use.
- Local hardening now prevents the production app from falling back to the migration database login when `APP_DATABASE_URL` is missing. Focused checks confirm liveness returns HTTP 200 and readiness returns HTTP 503 in that case; database and API builds pass. This fix is only in the local branch and has not reached Vercel.
- The Rust dependency lockfile is now committed so the Windows app uses a pinned Rust dependency set.
- Waves staging schema is present and forced tenant RLS was verified. Staging still needs a restricted-role reconciliation and live app smoke check before it can serve as a production rehearsal.
- The production configuration gate was run locally and correctly failed because production settings were not supplied to that shell. It lists 24 missing/invalid checks covering `NODE_ENV`, `JWT_SECRET`, database URLs, web/API origins, SMTP, backup encryption, and the desktop website URL. This local result does not inspect Vercel's private environment settings.
- GitHub reports successful branch deployment checks for `Vercel – school-saas` and `Vercel – school-saas-api` on this commit. These are not proof of a production release or live production configuration.
- The Main Admin school-name field now displays typed text normally; the optional temporary password is masked while being entered.
- Main Admin now has a school price calculator. It starts with 1,000 students, ₹5 per student per month, and a 15-day trial. The owner can change the student count, rate, monthly/yearly billing, setup/custom work fee, discount, tax, trial length, and offer notes. It prepares WhatsApp and email drafts; the owner reviews and sends them. New school accounts receive a 15-day trial by default, access is blocked after the trial or paid-through date, and Main Admin can set a paid-through date. Automatic payments and renewal reminders are not built.
- The owner selected `https://wavesedu.vercel.app`; it is now assigned to the Waves web project and its HTTPS home page responds.
- The local Windows installer has been built with this address, but it is unsigned and the live site is not ready. GitHub secret `SCHOOL_SAAS_WEB_URL` is still needed for the approved release workflow; the GitHub repository cannot currently be accessed. The Waves Vercel page confirms that no environment variables are set; none were changed. Chrome control is not connected to the Waves profile, and the other Chrome profile was left untouched.
- The Waves production project is currently `ACTIVE_HEALTHY` on Postgres 17.12. The current security and health advisors report no findings. Performance has no `auth_rls_initplan` warning and no unindexed foreign keys; 81 unused-index notices remain informational while production has no client workload. The 25 tenant RLS policies use the advisor-recommended scalar-subquery lookup, and all 42 foreign-key indexes are committed and applied.

## Must be completed before a client can use the live product

- [x] Create a dedicated Waves production Supabase project. Project: `school-saas-production`, region `ap-south-1`, ref `glnpzsbtjuyswwnpksmn`. The project was quoted at $0/month at creation. Do not use `school-saas-staging` for client data.
- [x] Apply the reviewed initial database schema and integrity constraints. The database contains 30 empty application tables.
- [x] Enable forced row-level security across all 30 application tables, verify all tenant tables are protected, remove direct table grants from Supabase `anon`, `authenticated`, and unused `service_role` API roles, and add explicit deny policies to five formerly unprotected tables. The web app has no direct Supabase client calls; it uses the server API.
- [ ] Reconcile Prisma migration tracking. The SQL schema exists, but Prisma's `_prisma_migrations` table does not; after restricted credentials are provisioned, mark the baseline migration as applied with Prisma and verify it before running future migrations. The new trial migration is not on production: the Waves database migration tool rejected it because its connection is not the owner of `schools`. The `postgres` role is an admin member of `saas_migrator` but cannot `SET ROLE`; do not weaken that setting without approval from the Supabase project owner.
- [ ] Enable the restricted production database logins and store their unique passwords in the Waves production secret manager. Role shells exist as `NOLOGIN`; no production passwords or application credentials are set.
- [x] Add `wavesedu.vercel.app` to the Waves `school-saas` Production project. Vercel showed “Valid Configuration,” and a direct HTTPS request to `/` returned HTTP 200.
- [ ] Configure the production database connection in the Waves projects using managed secret values; retest both health routes until they return HTTP 200. Do not copy secrets into chat or this repo.
- [x] Apply the tenant-RLS performance migrations and verify all 25 tenant policies retain tenant isolation, all 30 application tables still force RLS, and the `auth_rls_initplan` warnings are cleared.
- [x] Add indexes for the 42 foreign keys reported by the production advisor; verify all 70 production foreign keys now have a supporting index.
- [ ] Enter production database, login, email, and backup settings in the Waves-owned secret manager and Vercel projects. The latest environment-variable check could not be completed; earlier inspection showed no values, and none were changed. Production values still need to be configured.
- [ ] Configure offsite encrypted backup storage, retention, monitoring, and a successful restore rehearsal.
- [ ] Perform a live sign-in and principal/management workflow check against the production site.
- [ ] Set GitHub secret `SCHOOL_SAAS_WEB_URL` after the school HTTPS address is final, build the production installer, and verify hosted ERP launch on a school Windows PC.
  - [x] Built a local Windows installer using `https://wavesedu.vercel.app` (2.81 MiB). The address is in the compiled app.
  - [x] Confirmed the installer is unsigned. Do not give it to the school yet.
  - [ ] Verify the connection screen, retry button, and successful ERP launch on the school's Windows PC after the live health checks pass.
- [x] Guard the manual installer workflow so it rejects an empty, non-HTTPS, non-origin, local, or reserved example website URL before building.
- [ ] Sign the Windows installer with an Authenticode certificate before broad distribution, or explicitly accept an unsigned pilot installer. This build PC has no valid code-signing certificate with a private key in its current-user or machine certificate stores, and `signtool.exe` is not installed.
- [ ] Agree the manual plan, price, billing period, renewal date, suspension/grace rule, and support contact with the school. If automatic payment or expiry is required, that feature must be built and tested first.
- [ ] Merge/release the reviewed commit through the Waves production process. No production deployment or merge has been performed from this checkout.

## Details needed from the school or release owner

- The selected `https://wavesedu.vercel.app` is assigned to the Waves web project. The home page returns HTTP 200, but health routes return HTTP 500.
- The email sending account and SMTP settings (host, port, username, sender address). Put the password directly into the Waves secret settings; do not send it in chat.
- The offsite backup provider and storage location, the number of days to keep backups, and who should receive backup alerts. Storage access keys and encryption passwords belong in the secret manager.
- The agreed subscription fee, billing period, first renewal date, grace period before suspension, and support contact.
- An Authenticode signing certificate with its private key is not installed on this build PC. Provide one through the approved signing process, or approve an unsigned pilot installer.
- A school Windows PC and temporary principal and management sign-in accounts for the live workflow check.
- Waves Git push/release access for this checkout. The configured remote is `wavestech-labs/school-saas`; both local Git and the connected GitHub reader returned “Repository not found,” so the reviewed branch cannot yet be published through the configured remote.

## Access note

The dedicated Waves Technologies Supabase project is `school-saas-production`, separate from `school-saas-staging` and `waves-platform`. It is healthy and the Supabase security, performance, and health checks report no issues. A live check shows 30 public tables; the trial columns and Prisma migration-history table are absent, and both restricted app roles remain `NOLOGIN`. Applying the trial migration failed with “must be owner of table schools.” The `postgres` role has admin membership in `saas_migrator`, but its `SET` option is disabled. No database permissions or schema were changed by that failed attempt. The approved Waves Chrome window was used only for the `school-saas` project; the other Chrome profile was left untouched. Vercel showed “Valid Configuration” for `wavesedu.vercel.app`, but the environment page says “No Environment Variables Added.” Chrome control is not connected to the Waves profile. No Vercel environment variables, secrets, deployment, or merge were changed. The site home page responds over HTTPS, but API health routes return HTTP 500. The connected GitHub reader and local Git both report the configured repository `wavestech-labs/school-saas` as not found.

Use HTTPS for the ERP website. Plain HTTP does not protect sign-in details or school data and will appear insecure in modern browsers.

See [Waves staging deployment](WAVES_STAGING_DEPLOYMENT.md) and [operations runbook](OPERATIONS_RUNBOOK.md) for the operator steps. Never put credentials in this document or in chat.
