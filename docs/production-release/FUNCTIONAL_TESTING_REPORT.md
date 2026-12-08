# Functional testing report

**Date:** 2026-12-08  
**Status:** LOCAL PASS; all three code CI runs PASS; production workflows BLOCKED.

## Local tests

The latest full local `pnpm verify` completed successfully against a disposable PostgreSQL database after adding the subscription controls. The API suite passed 63/63 tests; package suites, migrations/RLS audit, browser workflows, and backup/restore tests also passed. The attendance load run completed 200 batches and verified 1,400 persisted rows, with zero errors and 178 ms p95 latency.

The attendance endpoint now inserts without overwriting, verifies duplicate requests against the stored key and payload, returns 409 for a changed submission, and retries recognized serialization/deadlock conflicts up to three times. Regression tests cover parallel identical requests, changed-payload retries, and conflicting submissions. Cashier payments now lock invoice rows and use a unique tenant-scoped idempotency key; regression tests cover duplicate retries and competing payments. The load test now assigns each batch its own date and checks actual persisted row counts; the old benchmark accidentally measured repeated overwrites of the same seven rows.

## Remote CI

GitHub run `48080741078` passed for attendance commit `2f11990`. Run `48083836329` passed all three jobs for cashier commit `517c851`, including the Windows installer build, database/RLS/API/browser checks, and type/lint checks. Subscription commit `098b32e` is pushed and its CI run `48088875790` passed all three jobs, including the Windows installer build.

## Production

Live production health checks previously returned HTTP 500. No principal/management sign-in, school registration, owner login, custom-domain/SSL provisioning, or production tenant-isolation workflow was completed. No production dummy data was created.

## Result

Do not call the product production-ready until the concurrency failure is understood and CI passes, followed by production smoke tests after safe configuration and recovery are in place.
