# HabeshaLoop

Ethiopian and Eritrean community marketplace — **Your community, closer.**

## What is implemented
- 20 main categories, 18 professional-service specialties, state and city filtering across all 50 states and DC, 15 sourced restaurant locations, 4 catering service entries, and 4 event planning agencies. Data coverage is incomplete; fictional examples are excluded from marketplace results.
- Local drafts, full-text browsing, and local saved listings.
- Dedicated HabeshaLoop Supabase cloud project, separate from HibreOne. Cloud ads use moderated approval; private messages are participant-only; profiles and cloud bookmarks are owner-only.
- Email/password sign-up, sign-in, password recovery, profile management, optional listing photo upload, public ad submission, moderation, business verification requests, reports, private inbox.
- Google OAuth sign-in integration prepared but disabled until credentials and redirects are configured.
- Stripe sandbox Checkout and signed webhook functions deployed; no payment credentials are committed and checkout remains disabled until sandbox secrets, a test price, webhooks and testing are completed.

## Run
```sh
git clone https://github.com/bizunehh17/HabeshaLoop.git
cd HabeshaLoop
python -m http.server 8000
```
Open http://localhost:8000. An HTTPS public host is required for the real authentication deployment. The public Supabase publishable key in cloud-config.js is intentionally browser-safe; authorization is enforced by database RLS. Never place service-role keys or OAuth/Stripe secrets in Git.

## Owner activation checklist
1. GitHub: [Settings → Pages](https://github.com/bizunehh17/HabeshaLoop/settings/pages), select Deploy from a branch, main, / (root). Verify the assigned Pages URL.
2. [HabeshaLoop Supabase dashboard](https://supabase.com/dashboard/project/qagxvvxcbezyekmsvnep): Authentication → URL Configuration. Set Site URL and allowed redirects to the verified Pages URL and approved local dev address. Configure authenticated email confirmation, password policies, email delivery and rate limits; test account creation, verification and recovery.
3. Sign up with the intended moderator's account and verify the email. In the SQL Editor the project owner must add the user's exact auth UUID to hl_admins. Do not grant admin status through editable user metadata.
4. If Google login is desired, use a Google Cloud OAuth web application specifically for HabeshaLoop. Add Supabase's displayed callback URL to Google authorized redirect URIs. Store its client ID/secret in Supabase's Google provider settings, not in source. Once sign-in and redirect are verified, set googleEnabled:true in cloud-config.js.
5. Publish an ad as a test user and approve it with the moderator. Test listing visibility, image upload, saves, reports, verification and messaging from a separate user account. Do not publish personal information.
6. Payments: use a Stripe sandbox, not live mode. Create a one-time seven-day promotion Price of USD $4.99 in a separate HabeshaLoop sandbox; do not use the existing HibreOne sandbox or live account. In Supabase Edge Function secrets set HL_SITE_URL, HL_STRIPE_TEST_KEY (sandbox restricted key, Checkout Sessions create/read and price/line-item read), HL_STRIPE_TEST_PRICE, and HL_STRIPE_WEBHOOK_SECRET. Configure the sandbox event destination to https://qagxvvxcbezyekmsvnep.supabase.co/functions/v1/hl-webhook for checkout.session.completed and checkout.session.async_payment_succeeded; test successful, failed and delayed payments plus duplicate delivery. Only after test completion set paymentsEnabled:true in cloud-config.js. Checkout explicitly rejects live keys/events, and grants a seven-day promotion after a verified paid event. Refund/dispute revocation, tax determination and production sandbox isolation are launch requirements. Never advertise or collect real money until those are addressed.

## Security and remaining validation
- Ten public tables have RLS enabled; schema was applied to the new project. The rollback-only database authorization tests in supabase/rls-checks.sql passed against the isolated project (no test data retained). The security advisor had no alerts at the time of the check. This is not an independent security audit.
- Frontend HTML/JavaScript syntax and element references were checked. Browser end-to-end sign-in, storage and payment tests have not been completed; production deployment is not verified.
- Before opening public registration, establish community rules, privacy policy, prohibited ads, spam/rate controls, report response procedures, age restrictions, data deletion and retention policies; test mobile accessibility. Listing photos use a private bucket and short-lived signed URLs; guests can only access photos for approved ads. Owners and moderators can inspect pending photos. Do not upload private information.
- The Stripe functions are fail-closed without settings. Current entitlement tables are intended only for sandbox development. Do not reuse them as-is for live monetization.

## Files
- index.html: public directory and classifieds interface
- cloud-config.js: public client configuration and disabled-provider flags
- cloud.js: authenticated marketplace functionality
- supabase/schema.sql: initial cloud schema and policies (new projects only; already applied to HabeshaLoop)
- supabase/rls-checks.sql: rollback-only authorization smoke tests
- supabase/prelaunch-hardening.sql: applied photo access policies and indexes; use only for provisioning/recovery
- supabase/prelaunch-rls-checks.sql: approved and unapproved image access, and two-way message isolation regression tests
- supabase/functions/hl-delete-account/index.ts: authenticated, explicitly confirmed account deletion
- supabase/functions/hl-checkout/index.ts: test-only Checkout creation
- supabase/functions/hl-webhook/index.ts: signed, test-only webhook fulfillment

Independent original project and brand; business records cite public business-owned sources. Fictional examples are excluded from marketplace results.


## Pre-release test update — December 17, 2026
- PASS: new account/privacy UI and removal of fictional listings implemented in source; JavaScript syntax and expected feature references checked. This is not a fresh browser test.
- PASS: six previously unindexed foreign-key constraints now have indexes; no database security advisor findings. Two overlapping-policy performance warnings remain, and unused-index informational notices are expected in a low-traffic test environment.
- PASS: rollback-only SQL regression tests confirm pending images are hidden from guests and buyers, owners can view their pending photos, approved images are visible to guests, and buyers and sellers can exchange messages while unrelated users cannot read them. No persistent QA accounts or records were created by these tests.
- IMPLEMENTED: account deletion endpoint verifies the bearer token and explicit confirmation; deletes owned images and the requesting account. Real endpoint/account deletion and live device tests remain unverified. The UI also has a separate local-data removal action.
- RELEASE UPDATE: private preview deployed successfully at https://habeshaloop-test-preview.bizunehh17.chatgpt.site/; browser QA confirmed 23 sourced directory entries, no fictional results, privacy dialog, and clearing QA bookmarks with persistence after refresh.
- PASS: synthetic rollback-only database deletion cascade test; profiles, listings, reviews and saved records removed for the synthetic user. No real account was deleted.
- PASS: extended rollback-only checks verified authorized listing insertion, bookmarks, private profiles, business verification requests and reporting; unrelated users cannot read or impersonate protected records.
- PENDING: actual email signup/verification and reset, Google OAuth, signed-image HTTP upload/download, authenticated browser messaging, actual deletion endpoint, Stripe sandbox payment/refund lifecycle and physical-device QA. A designated test inbox and owner-managed provider secrets are required. Do not publish the app or enable payments yet.

- Professional Services specialties: consulting, legal, accounting, financial planning, chiropractic, massage, men's/women's/unisex salons, mental health and allied therapies, marriage and family counseling, spiritual counseling, career coaching, and other professional services. The category/filter/posting/detail flow and database validation were tested. New listings remain moderated; business verification does not establish professional licensure.
