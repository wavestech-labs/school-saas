# Functional testing report

**Date:** 2026-12-08  
**Status:** LOCAL PASS; remote CI rerun pending push; production workflows BLOCKED.

## Local tests

The latest full local `pnpm verify` completed successfully against a disposable PostgreSQL database. The API suite passed 63/63 tests; other package suites, migrations/RLS audit, browser workflows, and backup/restore tests also passed. The 20-worker attendance load run completed 200 requests and verified 1,400 actual rows in the database, with zero errors and 341.49 ms p95 latency.

The attendance endpoint now inserts without overwriting, verifies duplicate requests against the stored key and payload, returns 409 for a changed submission, and retries recognized serialization/deadlock conflicts up to three times. Regression tests cover parallel identical requests, changed-payload retries, and conflicting submissions. Cashier payments now lock invoice rows and use a unique tenant-scoped idempotency key; regression tests cover duplicate retries and competing payments. The load test now assigns each batch its own date and checks actual persisted row counts; the old benchmark accidentally measured repeated overwrites of the same seven rows.

## Remote CI

GitHub run `48080741078` is running for commit `2f11990`; code/type checks and database/RLS/API/browser checks passed, but the Windows installer job was still running at last check. The later cashier-payment fix has only passed local verification so far and needs its own push and CI run.

## Production

Live production health checks previously returned HTTP 500. No principal/management sign-in, school registration, owner login, custom-domain/SSL provisioning, or production tenant-isolation workflow was completed. No production dummy data was created.

## Result

Do not call the product production-ready until the concurrency failure is understood and CI passes, followed by production smoke tests after safe configuration and recovery are in place.
