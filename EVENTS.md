# Events and tickets

[Browse events](https://habeshaloop.com/?events=1) or [start an event draft](https://habeshaloop.com/?post=Events).

## For organizers

1. Enter the title, host, venue, event category, time zone, start and end. For an online gathering, name the platform and use a public location for the search filters. Keep private joining credentials out of the ad.
2. Choose **Free tickets on HabeshaLoop**, **Sell through my ticket link**, or **Announcement only**. Use a public HTTPS URL for paid events. Describe the actual cost, refund terms and who to contact. HabeshaLoop never receives ticket money.
3. Drafts and HL Assist are free. Sign in, choose submission for review, and attach a flyer if desired. In **My account → My listings**, pay the existing $5 ad fee after approval. The ad runs for 30 days or until the event ends. Featured and Premium remain optional. An ad that expires before the event can be renewed manually.
4. For free events, open **My listings → Ticket counts & check-in**. Check-in opens four hours before the start and closes at the end. Scan with a supported browser or type the 20-character code. Confirm admission once. Check-in needs an internet connection.
5. An active reservation locks the event details. Description edits still go through review. If you cancel the event, unused passes will show the cancellation in My tickets. Contact attendees separately. For paid events, also close the external sale and manage refunds with the provider. HabeshaLoop does not send automatic cancellation emails.

## For attendees

A signed-in account can reserve one free ticket per event. Open **My tickets** from Events or My account for the QR and printed code. Keep both private. Cancelling an unused ticket releases your spot and invalidates its code. Expiration of an ad does not invalidate an issued ticket. Paid tickets and payment support come from the organizer's ticket provider.

## Release notes

Apply the base listing and billing schema, then the checkout concurrency migration, then `supabase/event-tickets.sql`. The latter preserves the existing approval, payment and promotion checks and prevents new checkout sessions for ended or cancelled events. Use the final version of the checkout function when updating billing. The event migration adds no products, webhooks, secret keys or new payment method.

Moderators should check flyer details, event location, schedule and the actual seller domain before approving an ad. A valid HTTPS link does not establish the identity or reliability of an organizer.

The CI database script starts an isolated PostgreSQL cluster using a private Unix socket. The private browser test runs the event form, ticket functions, QR encoding and decoding, cancellations and check-in against that cluster. It replaces sign-in and PostgREST with a local adapter and simulates a verified ad term without charging a card. A separate read-only check runs on the public website after a deployment to main. It checks navigation, the live event query, the sign-in gate and the form without submitting anything.
