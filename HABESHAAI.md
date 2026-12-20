# HabeshaAI Assistance

Your Smart Assistant for Better Listings.

## Release sequence

1. Use the existing HabeshaLoop project with schema.sql and professional-service-types.sql already installed. Apply supabase/ai.sql once, then supabase/tutor.sql. The first adds two service-only tables and one restricted RPC. The second extends the existing category constraint. The SQL tests are for an isolated database.
2. Deploy supabase/functions/hl-ai with index.ts and api.mjs. The handler verifies each bearer token with Auth and rejects anonymous sessions. The gateway can use --no-verify-jwt for asymmetric signing keys because verification happens inside the handler. HL_ORIGINS defaults to the apex and www HTTPS domains. For staging use a comma-separated list of exact trusted origins. Native clients can omit Origin and must authenticate.
3. Configure only a free-only account with billing disabled and enforce provider-side spending limits of zero. Set HL_OPENROUTER_KEY in Supabase Edge Function secrets for openrouter/free or an explicit :free model. Alternatively set HL_GROQ_KEY and HL_FREE_GROQ_MODEL on an unbilled Groq account. No automatic fallback. Never put secrets in Render static assets or source. Require JSON-object capable models and review the provider's retention terms. Free routing can change providers, availability and language quality. No application check can verify an external billing plan.
4. A verified owner account needs membership in hl_admins. Open Moderation → Manage HabeshaAI Assistance to choose the model, set limits and enable. The dashboard shows the last observed result, not a continuous probe. Estimates assume the free-only configuration. Daily and monthly limits reset at UTC boundaries. Provider attempts, including failures, use quota. Actor IDs are removed after 35 days on the next admitted request, or on account deletion. Aggregate history retains no prompts or generated text.
5. Test on staging with signed-in accounts, a real provider and human translation review before merging. Test owner vs non-owner edits, reapproval, admin access, photos, sign-in and existing checkout in test mode. Verify Render uses the build command in render.yaml. Merge only when ready for automatic deployment. Disable AI in admin to pause generation without disabling manual ads or owner edits.

## Client contract

POST /functions/v1/hl-ai with Supabase session bearer and JSON. For writing, send action, style, languages (one or two), options (category names), facts (listing field strings) and notes (current conversation). The output object contains editable fields or a follow-up reply. See assistant.js for exact values. The edit operation saves only explicitly submitted owner changes and clears approval in the same transaction. Stats and settings require server-side admin membership. No AI output is submitted automatically.

## Checks

Run node --test tests/api.test.mjs and python tests/browser.py with Playwright and Chromium installed (optional CHROME executable path). Execute tests/ai.sql on an isolated Supabase-compatible database with the schema installed. Tests use isolated fixtures and cannot establish live model quality, production credentials, or hosted payment behavior. Content screening and numeric comparisons can miss errors or reject valid text. Moderation and owner review remain necessary.

## Existing Render service

Run `node bundle-assistant.mjs` after changing assistant.js or assistant.css and commit the updated cloud.js and index.html together. Render currently publishes the bundled files. Google visibility follows Supabase Auth provider availability. The authenticated AI availability check returns only a boolean. Without a configured and enabled provider, users can use category guidance and write their own drafts. It makes no generation request in that mode. Checkout remains test-only and hidden until configured.
