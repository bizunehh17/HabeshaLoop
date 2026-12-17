# HabeshaLoop

**Your community, closer.** Ethiopian and Eritrean diaspora networking and classifieds, built as an independent project.

## Phase 1 — browser prototype
- Browse six listing categories: rentals, services, businesses, jobs, marketplace and events.
- Search titles/descriptions, filter by location and category, and sort listings.
- Save and unsave listings; view bookmarked results.
- Create, inspect and remove local listings.
- Responsive desktop and mobile interface with accessible form labels.
- All example listings are fictional; real accounts, public posting, messaging and payments are not implemented.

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

Original HabeshaLoop brand, interface and fictional sample content. No third-party source code, branding, or advertiser information is copied. The project draws inspiration from the general community classifieds product category.

