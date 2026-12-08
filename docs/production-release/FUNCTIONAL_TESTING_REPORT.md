# Functional testing report

**Date:** 2026-12-08  
**Status:** LOCAL PASS; remote CI rerun pending push; production workflows BLOCKED.

## Local tests

The latest full local `pnpm verify` completed successfully against a disposable PostgreSQL database. The API suite passed 61/61 tests; other package suites, migrations/RLS audit, browser workflows, and backup/restore tests also passed. The 20-worker attendance load run completed 200 requests and verified 1,400 actual rows in the database, with zero errors and 273.82 ms p95 latency.

The attendance endpoint now inserts without overwriting, verifies duplicate requests against the stored key and payload, returns 409 for a changed submission, and retries recognized serialization/deadlock conflicts up to three times. Regression tests cover parallel identical requests, changed-payload retries, and conflicting submissions. The load test now assigns each batch its own date and checks actual persisted row counts; the old benchmark accidentally measured repeated overwrites of the same seven rows.

## Remote CI

GitHub run #35 (`docs: record Waves preview verification`) failed the database/RLS/API job when parallel attendance requests returned HTTP 500. The fix has passed the full local disposable-database run; a new remote CI result is pending push.

## Production

Live production health checks previously returned HTTP 500. No principal/management sign-in, school registration, owner login, custom-domain/SSL provisioning, or production tenant-isolation workflow was completed. No production dummy data was created.

## Result

Do not call the product production-ready until the concurrency failure is understood and CI passes, followed by production smoke tests after safe configuration and recovery are in place.
