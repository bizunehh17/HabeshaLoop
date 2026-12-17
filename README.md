# HabeshaLoop

**Your community, closer.** Ethiopian and Eritrean diaspora networking and classifieds, built as an independent project.

## Phase 1 — browser prototype
- Browse 20 listing categories including restaurants, catering, event planners, event vendors, rentals, real estate, jobs, gigs, marketplace, vehicles, businesses, home services, personal care, childcare, professional services, education, transportation and community events.
- Browse all 50 US states and DC with dependent city filters and category quick links.
- Search by title, description, state and city; filter sourced directory entries, fictional samples and local listings.
- Initial directory: 15 restaurant locations across 10 states and DC, 4 catering service entries, and 4 event planning service entries. Some providers appear in more than one category. Event planners can be found by their advertised service areas.
- Directory entries include public official website links, source-check dates, and addresses/phone numbers where available. Coverage is not exhaustive; states with no researched entries display an explicit empty state.
- Save and unsave listings; view bookmarked results.
- Create, inspect and remove local listings.
- Responsive desktop and mobile interface with accessible form labels.
- Fictional classifieds are clearly labeled and separate from sourced business entries. Real accounts, public posting, messaging and payments are not implemented. Business availability is not independently confirmed.

## Run locally

```sh
git clone https://github.com/bizunehh17/HabeshaLoop.git
cd HabeshaLoop
python -m http.server 8000
```

Open http://localhost:8000. No dependencies or API keys are required. Local data persists in the browser's localStorage; it is not shared across users or devices.

## Deploy a preview

In GitHub repository Settings → Pages, select Deploy from a branch, then main and / (root). This hosts the static prototype. No deployment is required for local use.

## Proposed next phases
1. Supabase or equivalent database, authenticated profiles, server-side listing validation, owner access policies and image storage.
2. Public publishing, listing lifecycle, account recovery, abuse reporting and moderation.
3. Private in-app messaging, alerts, verified local business profiles, location search and multilingual support.
4. Optional premium listings and mobile apps after review of safety, privacy, payment and marketplace compliance requirements.

## Design

Original HabeshaLoop brand, interface and fictional sample content. No third-party source code, branding or proprietary classifieds content is copied; factual directory information is sourced from public business websites. The project draws inspiration from the general community classifieds product category.

