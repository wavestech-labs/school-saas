# Subscription readiness report

**Date:** 2026-12-08  
**Status:** IMPLEMENTED AND CI VERIFIED — commercial billing remains inactive.

## Implemented

- New school trial defaults to 15 days; subscription access checks expiry.
- Main Admin can set a plan and `paidThrough` date.
- Quote calculator supports monthly/yearly estimates, per-student price, setup fee, discount/tax, an offer trial period, and WhatsApp/email draft text.
- Main Admin can save monthly student prices, annual discounts, setup fees, default trial days, grace days, and support email/phone. Blank prices remain blank; no real price was invented.
- Paid activation records monthly/yearly period and end date. Main Admin can extend an expired/no-paid trial, and view subscription changes from audit history.
- Expired access is blocked after the configured grace period; expiry responses include saved support contacts.
- New settings table is server-only with forced RLS and Supabase Data API access revoked. Migration `20261208170000_platform_subscription_settings` passed local migration/RLS verification.
- API tests cover SaaS Admin-only settings access, validation, grace access/blocking, trial extension, paid-through period, and history. Full local `pnpm verify` passed.

## Missing

- No automatic payments or billing notifications; manual monthly/yearly renewals only.
- Final prices, grace and renewal terms, and support contacts are still unset until approved by the owner.
- No tested payment provider; payment collection remains inactive.
- The task explicitly leaves final prices, legal terms, and support contact to the owner; none were invented.

## Result

Keep billing manual and commercial settings inactive until the owner defines them. Changes are pushed in commit `098b32e`; GitHub CI run `48088875790` passed all three jobs. The production migration has not been applied.
