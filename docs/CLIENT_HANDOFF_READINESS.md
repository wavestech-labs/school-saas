# School ERP client handoff status

Updated 7 December 2026. This is a plain-language status for the first school release.

## What the first release is

- Staff use the School ERP from the Windows installer or the hosted website.
- School records stay in the online database. The desktop installer does not contain an offline copy.
- The Windows app starts with a small bundled connection screen. It checks that the website and database are ready before opening the hosted ERP. If they are unavailable, it shows a clear message and a retry button.
- Once the ERP is open, its online guard locks the screens if internet or server access is lost. No school records are saved offline.
- Main Admin can manually set a school's plan and switch its access between active and suspended. Automatic payment collection and automatic expiry are not implemented.

## Ready in the project

- Release branch: `codex/production-readiness`; latest code commit is `8f4f2f8` (`perf: index production foreign keys`), followed by local documentation-only commits. The 42 Prisma foreign-key index definitions and production-applied migration are committed; full local release verification passed. Git reports this branch ahead of its cached upstream reference; the configured private remote cannot currently be resolved, so review and release through Waves are still pending.
- GitHub Actions run `47664872172` passed on earlier code commit `8429a09`. It includes code quality, full database/RLS/security/browser workflows, and a Windows installer package build using a reserved test address. Newer local changes have not been pushed or CI-verified. The configured GitHub remote currently reports `Repository not found`.
- Waves Vercel checks passed for the branch deployments. They do not prove that production settings or the school's live address are configured.
- Full local `pnpm verify` passed on 7 December 2026 after the production runtime database-login hardening. It built all packages, applied all four Prisma migrations to a disposable database, passed 100 tests, audited forced RLS, exercised attendance load (200 batches, zero errors, p95 307 ms), completed encrypted backup/restore and tamper checks, and passed real-browser role and cross-tenant workflows. A production-mode check with only the migration URL confirmed liveness returns HTTP 200 and readiness returns HTTP 503. These checks do not validate production credentials, hosting settings, or a client PC.
- Fresh `pnpm audit` and `pnpm audit --prod` checks on 7 December 2026 reported no known dependency vulnerabilities.
- A Windows 11 Pro local test build produced `SchoolSaaS_1.0.0_x64-setup.exe` (2.81 MiB). It uses the reserved `https://school-saas.invalid` address and is unsigned. Running the built app showed the offline block screen; clicking “Try again” retried and kept the app blocked. This verifies the connection screen and retry behavior only. The production ERP launch was not testable, and this installer must not be given to the school.
- Live Waves Vercel check on 7 December: both dedicated projects (`school-saas` and `school-saas-api`) show “No Environment Variables Added.” The web project has only the default `school-saas-six-dun.vercel.app` production domain; no school domain is configured. Its `/api/health/live` and `/api/health/ready` routes return HTTP 500. The separate API project's `/api/health/live` also returns HTTP 500. Do not use this deployment for school data. Production settings and a final HTTPS school address are still needed; readiness must return HTTP 200 before sign-in or client data use.
- Local hardening now prevents the production app from falling back to the migration database login when `APP_DATABASE_URL` is missing. Focused checks confirm liveness returns HTTP 200 and readiness returns HTTP 503 in that case; database and API builds pass. This fix is only in the local branch and has not reached Vercel.
- The Rust dependency lockfile is now committed so the Windows app uses a pinned Rust dependency set.
- Waves staging schema is present and forced tenant RLS was verified. Staging still needs a restricted-role reconciliation and live app smoke check before it can serve as a production rehearsal.
- The production configuration gate was run locally and correctly failed because production settings were not supplied to that shell. It lists 24 missing/invalid checks covering `NODE_ENV`, `JWT_SECRET`, database URLs, web/API origins, SMTP, backup encryption, and the desktop website URL. This local result does not inspect Vercel's private environment settings.
- GitHub reports successful branch deployment checks for `Vercel – school-saas` and `Vercel – school-saas-api` on this commit. These are not proof of a production release or live production configuration.
- The Main Admin school-name field now displays typed text normally; the optional temporary password is masked while being entered.
- Main Admin now has a school price calculator. It starts with 1,000 students, ₹3 per student per month, and a 15-day trial. The owner can change the student count, rate, monthly/yearly billing, setup/custom work fee, discount, tax, trial length, and offer notes. It prepares WhatsApp and email drafts; the owner reviews and sends them. This quote tool does not create or automatically expire a real school subscription.
- The owner selected `https://wavesedu.vercel.app` as the desired website address. It still needs to be added and checked on the Waves Vercel project; if unavailable, use a domain the company owns.
- The Windows installer still needs the final HTTPS ERP address in GitHub secret `SCHOOL_SAAS_WEB_URL`. The repository is accessible in the Waves Chrome session, and its GitHub Actions secrets page shows no repository secrets. The Waves Vercel team is accessible in the separate Chrome window signed in as `wavestech.devops@gmail.com`; the other Chrome profile was left untouched. No Vercel settings or secrets have been changed.
- The Waves production project is currently `ACTIVE_HEALTHY` on Postgres 17.12. The current security and health advisors report no findings. Performance has no `auth_rls_initplan` warning and no unindexed foreign keys; 81 unused-index notices remain informational while production has no client workload. The 25 tenant RLS policies use the advisor-recommended scalar-subquery lookup, and all 42 foreign-key indexes are committed and applied.

## Must be completed before a client can use the live product

- [x] Create a dedicated Waves production Supabase project. Project: `school-saas-production`, region `ap-south-1`, ref `glnpzsbtjuyswwnpksmn`. The project was quoted at $0/month at creation. Do not use `school-saas-staging` for client data.
- [x] Apply the reviewed initial database schema and integrity constraints. The database contains 30 empty application tables.
- [x] Enable forced row-level security across all 30 application tables, verify all tenant tables are protected, remove direct table grants from Supabase `anon`, `authenticated`, and unused `service_role` API roles, and add explicit deny policies to five formerly unprotected tables. The web app has no direct Supabase client calls; it uses the server API.
- [ ] Reconcile Prisma migration tracking. The SQL schema exists, but Prisma's `_prisma_migrations` table does not; after restricted credentials are provisioned, mark the baseline migration as applied with Prisma and verify it before running future migrations.
- [ ] Enable the restricted production database logins and store their unique passwords in the Waves production secret manager. Role shells exist as `NOLOGIN`; no production passwords or application credentials are set.
- [ ] Add and check the selected HTTPS address `https://wavesedu.vercel.app` in the Waves web projects.
- [ ] Configure the production database connection in the Waves projects using managed secret values; retest both health routes until they return HTTP 200. Do not copy secrets into chat or this repo.
- [x] Apply the tenant-RLS performance migrations and verify all 25 tenant policies retain tenant isolation, all 30 application tables still force RLS, and the `auth_rls_initplan` warnings are cleared.
- [x] Add indexes for the 42 foreign keys reported by the production advisor; verify all 70 production foreign keys now have a supporting index.
- [ ] Enter production database, login, email, and backup settings in the Waves-owned secret manager and Vercel projects. The intended Waves Chrome session is available, but project settings currently have no environment variables. Production values are not configured.
- [ ] Configure offsite encrypted backup storage, retention, monitoring, and a successful restore rehearsal.
- [ ] Perform a live sign-in and principal/management workflow check against the production site.
- [ ] Set GitHub secret `SCHOOL_SAAS_WEB_URL` after the school HTTPS address is final, build the production installer, and verify hosted ERP launch on a school Windows PC.
  - [x] Local Windows 11 test build showed the offline screen and its retry button; address used was the reserved `.invalid` test origin.
  - [ ] Verify successful launch using the real HTTPS production site. The current test installer is unsigned and must not be distributed.
- [x] Guard the manual installer workflow so it rejects an empty, non-HTTPS, non-origin, local, or reserved example website URL before building.
- [ ] Sign the Windows installer with an Authenticode certificate before broad distribution, or explicitly accept an unsigned pilot installer.
- [ ] Agree the manual plan, price, billing period, renewal date, suspension/grace rule, and support contact with the school. If automatic payment or expiry is required, that feature must be built and tested first.
- [ ] Merge/release the reviewed commit through the Waves production process. No production deployment or merge has been performed from this checkout.

## Details needed from the school or release owner

- The owner selected `https://wavesedu.vercel.app`; confirm Vercel can assign it to this project. If it is already taken, choose a domain the company owns.
- The email sending account and SMTP settings (host, port, username, sender address). Put the password directly into the Waves secret settings; do not send it in chat.
- The offsite backup provider and storage location, the number of days to keep backups, and who should receive backup alerts. Storage access keys and encryption passwords belong in the secret manager.
- The agreed subscription fee, billing period, first renewal date, grace period before suspension, and support contact.
- Either an Authenticode signing certificate for the installer or clear approval to give the school an unsigned pilot installer.
- A school Windows PC and temporary principal and management sign-in accounts for the live workflow check.
- Waves Git push/release access for this checkout. The repository is visible in the Waves Chrome session, but the local Git remote currently returns “Repository not found,” so the reviewed branch cannot yet be published through the configured remote.

## Access note

The dedicated Waves Technologies Supabase project is `school-saas-production`, separate from `school-saas-staging` and `waves-platform`. The existing Waves Chrome window is signed in as `wavestech.devops@gmail.com` and provides access to the Waves Vercel team and GitHub repository. The separate Chrome profile for other work was left untouched. No production settings, domains, secrets, deployments, or merges were changed. The owner selected `https://wavesedu.vercel.app`, but it has not been added or verified. Production settings remain unconfigured because managed credentials and service details are not available. A live database check shows the `postgres` role has a Supabase-granted `saas_migrator` membership with admin option enabled but `SET` and inheritance disabled; this is platform-granted, not a temporary grant created by the index migration.

Use HTTPS for the ERP website. Plain HTTP does not protect sign-in details or school data and will appear insecure in modern browsers.

See [Waves staging deployment](WAVES_STAGING_DEPLOYMENT.md) and [operations runbook](OPERATIONS_RUNBOOK.md) for the operator steps. Never put credentials in this document or in chat.
