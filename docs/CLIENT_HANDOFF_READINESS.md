# School ERP client handoff status

Updated 6 December 2026. This is a plain-language status for the first school release.

## What the first release is

- Staff use the School ERP from the Windows installer or the hosted website.
- School records stay in the online database. The desktop installer does not contain an offline copy.
- The Windows app starts with a small bundled connection screen. It checks that the website and database are ready before opening the hosted ERP. If they are unavailable, it shows a clear message and a retry button.
- Once the ERP is open, its online guard locks the screens if internet or server access is lost. No school records are saved offline.
- Main Admin can manually set a school's plan and switch its access between active and suspended. Automatic payment collection and automatic expiry are not implemented.

## Ready in the project

- Release branch: `codex/production-readiness`; latest application commit: `8429a09` (`fix: correct school onboarding field visibility`).
- GitHub Actions run `47664872172` passed on that exact commit. It includes code quality, full database/RLS/security/browser workflows, and a Windows installer package build using a reserved test address. That test installer was not provided to the school.
- Waves Vercel checks passed for the branch deployments. They do not prove that production settings or the school's live address are configured.
- Local build and full disposable-database, security, role-flow, load, and backup/restore checks passed after the offline-message change.
- The Rust dependency lockfile is now committed so the Windows app uses a pinned Rust dependency set.
- Waves staging schema is present and forced tenant RLS was verified. Staging still needs a restricted-role reconciliation and live app smoke check before it can serve as a production rehearsal.
- The production configuration gate was run locally and correctly failed because production settings were not supplied to that shell. It lists 24 missing/invalid checks covering `NODE_ENV`, `JWT_SECRET`, database URLs, web/API origins, SMTP, backup encryption, and the desktop website URL. This local result does not inspect Vercel's private environment settings.
- GitHub reports successful branch deployment checks for `Vercel – school-saas` and `Vercel – school-saas-api` on this commit. These are not proof of a production release or live production configuration.
- The Main Admin school-name field now displays typed text normally; the optional temporary password is masked while being entered.
- The GitHub repository currently has no Actions secrets, so the Windows installer workflow cannot build until `SCHOOL_SAAS_WEB_URL` is configured.

## Must be completed before a client can use the live product

- [ ] Create and configure a dedicated Waves production Supabase project. Do not use `school-saas-staging` for client data.
- [ ] Confirm the client's website address and configure that exact HTTPS address in the Waves web projects.
- [ ] Enter production database, login, email, and backup settings in the approved secret manager.
- [ ] Configure offsite encrypted backup storage, retention, monitoring, and a successful restore rehearsal.
- [ ] Perform a live sign-in and principal/management workflow check against the production site.
- [ ] Add GitHub secret `SCHOOL_SAAS_WEB_URL` after the website address is final, build the Windows installer, and confirm the connection screen, retry button, and hosted ERP launch on a supported Windows PC.
- [ ] Sign the Windows installer with an Authenticode certificate before broad distribution, or explicitly accept an unsigned pilot installer.
- [ ] Agree the manual plan, price, billing period, renewal date, suspension/grace rule, and support contact with the school. If automatic payment or expiry is required, that feature must be built and tested first.
- [ ] Merge/release the reviewed commit through the Waves production process. No production deployment or merge has been performed from this checkout.

## Access note

The user provided the Waves Technologies organization URL, and it is open in a separate Chrome window. It shows `school-saas-staging` and `waves-platform`; neither is the production database. The Chrome session controlled by Codex and the connected Supabase tool still use the personal `Saransh Rai` account and cannot access the Waves tab. No production project was created and no Supabase settings were changed. Do not change the shared connector or use the personal organization. Connect the Supabase tool to Waves Technologies or expose the approved Waves session to the supported browser controls before creating production resources. Check and confirm any quoted project charge before creation. GitHub repo access was verified using the saved Waves identity; the shared active GitHub login remains personal.

Use HTTPS for the ERP website. Plain HTTP does not protect sign-in details or school data and will appear insecure in modern browsers.

See [Waves staging deployment](WAVES_STAGING_DEPLOYMENT.md) and [operations runbook](OPERATIONS_RUNBOOK.md) for the operator steps. Never put credentials in this document or in chat.
