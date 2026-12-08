# Subscription readiness report

**Date:** 2026-12-08  
**Status:** PARTIAL — trial and quote tools exist; billing is not production-ready.

## Implemented

- New school trial defaults to 15 days; subscription access checks expiry.
- Main Admin can set a plan and `paidThrough` date.
- Quote calculator supports monthly/yearly estimates, per-student price, setup fee, discount/tax, an offer trial period, and WhatsApp/email draft text.

## Missing

- A saved/configurable production price catalog and final approved commercial terms.
- Grace period, renewal workflow, payment history, billing notifications, and support contact settings.
- Automatic payments and tested payment-provider integration.
- The task explicitly leaves final prices, legal terms, and support contact to the owner; none were invented.

## Result

Keep billing manual and commercial settings inactive until the owner defines them. Expiry behavior exists in code but needs production configuration and workflow verification before client use.
