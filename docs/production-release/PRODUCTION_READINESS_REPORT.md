# Production readiness report

**Date:** 2026-12-08
**Final status:** **NOT READY**

## Completed in this checkout

- Audited the Waves Vercel and Supabase project selection without using the personal accounts or changing unrelated projects.
- Added shared-project school-domain registration, suggestions, server-side Vercel integration, tenant-domain login mapping, reserved-name checks, canonical database constraints, and local tests.
- Fixed a migration portability issue found by local verification.
- Full disposable-database build, migration, security, backup/restore, load, and browser verification passed.
- Vercel created a Ready preview deployment for commit `3daffee`; the preview health endpoint did not return the expected JSON, so this confirms the build only.
- Created the eight requested reports in this folder.

## Blockers before a school can use it

1. Production web and API health checks return HTTP 500.
2. The `school-saas` production project has only `NEXT_PUBLIC_API_URL`, `WEB_APP_URL`, and `CORS_ORIGINS`; the separate API project has no variables. The configuration gate reports 24 missing/invalid settings.
3. No verified off-site encrypted backup, retention, monitoring, or production restore rehearsal exists. Supabase organization is Free; official guidance says Free projects should export and keep their own off-site backups.
4. The school-domain migration has not been applied to production.
5. No Vercel domain credential is configured, so live address availability/attachment cannot be tested.
6. Domain flow, SSL, retry and failure recovery have not been verified against production.
7. `pnpm lint` is currently a no-op in packages; it does not run a linter.
8. Current Hobby domain quota is 50 domains per project. One address per school therefore has a hard capacity limit unless the architecture changes or the plan changes.
9. No production sign-in, school registration, owner login, or cross-tenant browser check could be completed.

## Next steps

1. Agree on an off-site encrypted backup destination that is already available and does not require an unapproved purchase or plan upgrade.
2. Create and verify a restorable production backup.
3. Configure database, JWT, SMTP, backup, URL, and domain settings only in the correct server-side Waves Vercel runtime.
4. Diagnose the Vercel function errors and make health endpoints return 200 before release.
5. Run the configuration verifier and production health checks again.
6. Apply the migration through the Waves Supabase migration workflow and verify the schema/row counts.
7. Run a real Admin registration and school login workflow using a controlled, documented test entity; remove only that test entity after verification.
8. Review the pushed preview commit `4111a81`; after all blockers clear, merge through the Waves production process.

## Evidence links

- [Waves Vercel project: school-saas](https://vercel.com/waves-tech-dev-ops/school-saas)
- [Waves Supabase production project](https://supabase.com/dashboard/project/glnpzsbtjuyswwnpksmn)
- [Vercel domain limits](https://vercel.com/docs/limits)
- [Supabase backups](https://supabase.com/docs/guides/platform/backups)
