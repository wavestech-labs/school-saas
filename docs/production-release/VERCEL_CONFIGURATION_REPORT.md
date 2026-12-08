# Vercel configuration report

**Date:** 2026-12-08
**Status:** INCOMPLETE — no production settings were changed.

## Projects

| Project | Purpose | Project ID | Production URL | Production variables seen |
|---|---|---|---|---|
| `school-saas` | Next.js web app and embedded `/api` handler | `prj_ICMOEuy7ElPlBKYsqeHO5IuWlBMP` | [wavesedu.vercel.app](https://wavesedu.vercel.app) | `NEXT_PUBLIC_API_URL`, `WEB_APP_URL`, `CORS_ORIGINS` |
| `school-saas-api` | Separate API deployment | `prj_XSiZeRCDtglBUM91W3gDA9oF9ztv` | `school-saas-api-five.vercel.app` | None |

Values were kept masked. No secrets were revealed or copied. The frontend project also builds `apps/web-admin/src/app/api/[...path]/route.ts`, which imports and runs the API app. Therefore the actual `/api` runtime needs the database and application settings on `school-saas`; putting them only on `school-saas-api` will not configure that route.

## Required settings not confirmed

- `NEXT_PUBLIC_PLATFORM_HOST=wavesedu.vercel.app`
- Database URLs for the restricted app and migrator roles, plus the schema URL
- A strong `JWT_SECRET`
- SMTP settings for password recovery
- Backup passphrase and a separate backup destination
- `VERCEL_TOKEN`, `VERCEL_TEAM_ID`, and `VERCEL_PROJECT_ID` for the domain-provisioning code

The production configuration verifier reported 24 issues, including missing database, email, backup, URL, and JWT settings. The API project has no production environment variables. No key was created and no values were entered.

## Live checks

- `https://wavesedu.vercel.app/api/health/live`: HTTP 500
- `https://wavesedu.vercel.app/api/health/ready`: HTTP 500
- `https://school-saas-api-five.vercel.app/api/health/live`: HTTP 500, function invocation failed
- `https://school-saas-api-five.vercel.app/api/health/ready`: HTTP 500, function invocation failed

No production release or rollback was performed. The Vercel dashboard could not provide usable runtime log detail during this check.
