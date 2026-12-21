# HabeshaLoop

Ethiopian and Eritrean community marketplace — **Your community, closer.**

## What is implemented
- 20 main categories, 18 professional-service specialties, state and city filtering across all 50 states and DC, 15 sourced restaurant locations, 4 catering service entries, and 4 event planning agencies. Data coverage is incomplete; fictional examples are excluded from marketplace results.
- Local drafts, full-text browsing, and local saved listings.
- Dedicated HabeshaLoop Supabase cloud project, separate from HibreOne. Cloud ads use moderated approval; private messages are participant-only; profiles and cloud bookmarks are owner-only.
- Email/password sign-up, sign-in, password recovery, profile management, optional listing photo upload, public ad submission, moderation, business verification requests, reports, private inbox.
- Google OAuth sign-in integration prepared but disabled until credentials and redirects are configured.
- Stripe Checkout for a $5 Standard listing, $4.99 Featured and $9.99 Premium promotions. Access depends on the database release switch and the server's live price checks. See [billing operations](BILLING.md).

## Run
```sh
git clone https://github.com/bizunehh17/HabeshaLoop.git
cd HabeshaLoop
python -m http.server 8000
```
Open http://localhost:8000. An HTTPS public host is required for the real authentication deployment. The public Supabase publishable key in cloud-config.js is intentionally browser-safe; authorization is enforced by database RLS. Never place service-role keys or OAuth/Stripe secrets in Git.

## Deployment

Render automatically builds the static site from main. Supabase hosts authentication, database authorization, storage, HL Assist and the Stripe functions. Keep the functions and SQL out of the static publish folder. The existing database is managed through Supabase migrations. The original schema is historical.

## Files
- index.html: public directory and classifieds interface
- cloud-config.js: public client configuration
- cloud.js: authenticated marketplace functionality
- supabase/schema.sql: initial cloud schema and policies (new projects only; already applied to HabeshaLoop)
- supabase/rls-checks.sql: rollback-only authorization smoke tests
- supabase/prelaunch-hardening.sql: applied photo access policies and indexes; use only for provisioning/recovery
- supabase/prelaunch-rls-checks.sql: approved and unapproved image access, and two-way message isolation regression tests
- supabase/functions/hl-delete-account/index.ts: authenticated, explicitly confirmed account deletion
- supabase/functions/hl-checkout/index.ts: authenticated checkout creation and resumption
- supabase/functions/hl-webhook/index.ts: signed webhook verification and fulfillment

Independent original project and brand; business records cite public business-owned sources. Fictional examples are excluded from marketplace results.


## Historical pre-release notes from December 17, 2026
- PASS: new account/privacy UI and removal of fictional listings implemented in source; JavaScript syntax and expected feature references checked. This is not a fresh browser test.
- PASS: six previously unindexed foreign-key constraints now have indexes; no database security advisor findings. Two overlapping-policy performance warnings remain, and unused-index informational notices are expected in a low-traffic test environment.
- PASS: rollback-only SQL regression tests confirm pending images are hidden from guests and buyers, owners can view their pending photos, approved images are visible to guests, and buyers and sellers can exchange messages while unrelated users cannot read them. No persistent QA accounts or records were created by these tests.
- IMPLEMENTED: account deletion endpoint verifies the bearer token and explicit confirmation; deletes owned images and the requesting account. Real endpoint/account deletion and live device tests remain unverified. The UI also has a separate local-data removal action.
- RELEASE UPDATE: private preview deployed successfully at https://habeshaloop-test-preview.bizunehh17.chatgpt.site/; browser QA confirmed 23 sourced directory entries, no fictional results, privacy dialog, and clearing QA bookmarks with persistence after refresh.
- PASS: synthetic rollback-only database deletion cascade test; profiles, listings, reviews and saved records removed for the synthetic user. No real account was deleted.
- PASS: extended rollback-only checks verified authorized listing insertion, bookmarks, private profiles, business verification requests and reporting; unrelated users cannot read or impersonate protected records.
- PENDING: actual email signup/verification and reset, Google OAuth, signed-image HTTP upload/download, authenticated browser messaging, actual deletion endpoint, Stripe sandbox payment/refund lifecycle and physical-device QA. A designated test inbox and owner-managed provider secrets are required. Do not publish the app or enable payments yet.

- Professional Services specialties: consulting, legal, accounting, financial planning, chiropractic, massage, men's/women's/unisex salons, mental health and allied therapies, marriage and family counseling, spiritual counseling, career coaching, and other professional services. The category/filter/posting/detail flow and database validation were tested. New listings remain moderated; business verification does not establish professional licensure.
