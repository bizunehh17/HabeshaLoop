# HabeshaLoop listing payments

## Customer experience

Drafts on the device and HL Assist remain free. A signed-in customer submits an ad for moderator review. From **My account → My listings** the owner can pay $5 once after approval. Stripe verifies payment before the 30-day term starts. A submission that loses approval during checkout waits for another approval. Edits to a running term require review and preserve its original end date.

Only the ads already approved at migration time are exempt. A new ad needs both approval and a current term. After 720 hours the database excludes it from public results. A customer can renew for $5 after expiry. There are no subscriptions or automatic charges.

Featured costs $4.99 for seven days. Premium costs $9.99 for 30 days. Promotions cannot extend or restore the underlying listing. Customers can check checkout status, term dates and refunds in **Payment history**.

## Operations

- Render serves the static files from the main branch. Deploy both Edge Functions with the same shared billing module. The checkout function validates bearer tokens using Supabase Auth. The webhook verifies the raw body and Stripe signature before processing an event.
- The initial schema and staging ledger predate this release. The upgrade order for the existing project is `supabase/listing-billing.sql`, then `supabase/checkout-concurrency.sql`. Both are already applied. Never replay the legacy exemption on current production rows.
- Keep HL_STRIPE_TEST_KEY, HL_STRIPE_LIVE_KEY, HL_STRIPE_WEBHOOK_SECRET and HL_STRIPE_LIVE_WEBHOOK_SECRET in Supabase Edge secrets. Use scoped credentials with Checkout Sessions write, and read access to prices, line items, PaymentIntents, charges and disputes. Each mode has its own price catalogue, key and signing secret.
- The service-only row in `hl_billing_control` gates new live checkouts. To pause new payments, a database operator can set `enabled=false` on the singleton. Keep webhook processing active. Sessions already issued by Stripe remain valid until they expire or are closed. Existing placements and refunds continue to work.
- Both event destinations point to `hl-webhook`. Receive Checkout completion, asynchronous success and failure, expiry, charge refunds, disputes opened and closed, and refund updates. A signed event triggers fresh session, line item and charge verification. Stripe metadata is checked against the stored owner and listing. Returning to the site alone cannot grant a term.
- Issue approved refunds in the matching HabeshaLoop Stripe Dashboard after confirming the listing, owner, amount and original payment. Full refunds remove the corresponding placement. Partial refunds and open disputes pause it for review. A won dispute restores only the remaining original term. A refund of an older payment cannot cancel a newer term.
- For unresolved payments compare the Stripe Dashboard and ledger, check Edge logs for billing retries and redeliver the Stripe event after resolving the issue. Do not mark an order paid manually. Removing an ad keeps the financial reference for dispute and refund handling.
- Private test ads must be created with the server-only sandbox flag before review. Test owners can access their own sandbox rows and never use them for live payments. Public results exclude sandbox rows even with simulated approval and a valid paid term.

## Verification

Run `node --test tests/billing.test.cjs` with Node 24. The GitHub workflow also runs Playwright against isolated guest and owner fixtures at four widths. Run `tests/visibility.sql` with a migration owner to test authorization and transaction behavior. It rolls back the test fixture.

The release exercise used hosted Stripe sandbox Checkout and signed callbacks for Standard, Featured, Premium and a manual renewal. It covered a card decline, concurrent clicks, cancellation and resumption, full and partial refunds, revocation and a refund against an older term. Expiry was accelerated only on private data. Asynchronous payment states and dispute transitions have automated regression coverage.
