# School ERP client handoff status

Updated 6 December 2026. This is a plain-language status for the first school release.

## What the first release is

- Staff use the School ERP from the Windows installer or the hosted website.
- School records stay in the online database. The desktop installer does not contain an offline copy.
- If the database is unavailable, the ERP blocks its screens. If the internet or website is unavailable, the desktop window cannot load the hosted ERP.
- When the internet is completely unavailable, the desktop window currently shows the WebView connection error; a branded retry popup is not implemented for that case. The database-down lock message works when the website itself loads.
- Main Admin can manually set a school's plan and switch its access between active and suspended. Automatic payment collection and automatic expiry are not implemented.

## Ready in the project

- Release branch: `codex/production-readiness`, commit `ffc6f686b84f57e18d791133f171f5ee5ba396dd`.
- Latest GitHub Actions run: `47658793362`, passed on that commit.
- Vercel checks for the Waves-owned `school-saas` and `school-saas-api` projects passed for that branch commit. These are branch deployment checks, not evidence of a configured production environment.
- Local build, security, database-isolation, role-flow, load, and backup/restore checks passed before this handoff record was written.
- Waves staging schema is present and forced tenant RLS was verified. Staging still needs a restricted-role reconciliation and live app smoke check before it can serve as a production rehearsal.
- The production configuration gate was run locally and correctly failed because production settings were not supplied to that shell. It lists 24 missing/invalid checks covering `NODE_ENV`, `JWT_SECRET`, database URLs, web/API origins, SMTP, backup encryption, and the desktop website URL. This local result does not inspect Vercel's private environment settings.
- The GitHub repository currently has no Actions secrets, so the Windows installer workflow cannot build until `SCHOOL_SAAS_WEB_URL` is configured.

## Must be completed before a client can use the live product

- [ ] Create and configure a dedicated Waves production Supabase project. Do not use `school-saas-staging` for client data.
- [ ] Confirm the client's website address and configure that exact HTTPS address in the Waves web projects.
- [ ] Enter production database, login, email, and backup settings in the approved secret manager.
- [ ] Configure offsite encrypted backup storage, retention, monitoring, and a successful restore rehearsal.
- [ ] Perform a live sign-in and principal/management workflow check against the production site.
- [ ] Add GitHub secret `SCHOOL_SAAS_WEB_URL` after the website address is final, build the Windows installer, and install/smoke-test it on a supported Windows PC.
- [ ] Decide whether the offline internet error requires a branded popup and retry control before the school accepts the Windows app.
- [ ] Sign the Windows installer with an Authenticode certificate before broad distribution, or explicitly accept an unsigned pilot installer.
- [ ] Agree the manual plan, price, billing period, renewal date, suspension/grace rule, and support contact with the school. If automatic payment or expiry is required, that feature must be built and tested first.
- [ ] Merge/release the reviewed commit through the Waves production process. No production deployment or merge has been performed from this checkout.

## Access note

The current browser session shows a personal Vercel account, not the approved Waves Chrome session. Do not change Vercel or Supabase settings from that personal session. GitHub repo access was verified using the saved Waves identity; the shared active GitHub login remains personal.

See [Waves staging deployment](WAVES_STAGING_DEPLOYMENT.md) and [operations runbook](OPERATIONS_RUNBOOK.md) for the operator steps. Never put credentials in this document or in chat.
