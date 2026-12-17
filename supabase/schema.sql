-- HabeshaLoop isolated schema. Apply only to the dedicated HabeshaLoop project.
begin;
create table public.hl_admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.hl_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check (char_length(display_name) between 1 and 80),
 created_at timestamptz not null default now()
);
create table public.hl_listings (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null check (char_length(trim(title)) between 1 and 80),
 category text not null check (category in ('Restaurants','Catering','Event Planning','Event Vendors','Rentals','Real Estate','Jobs','Gigs','Marketplace','Vehicles','Businesses','Services','Home Services','Personal Care','Childcare & Caregiving','Professional Services','Education & Tutoring','Transportation','Events','Community')),
 state text not null check (state in ('AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY')),
 city text not null check (char_length(trim(city)) between 1 and 60),
 price text not null default '' check (char_length(price)<=50),
 description text not null check (char_length(trim(description)) between 1 and 1000),
 image_path text check (image_path is null or (image_path like owner_id::text || '/%' and char_length(image_path)<250)),
 created_at timestamptz not null default now()
);
create table public.hl_reviews (
 listing_id uuid primary key references public.hl_listings(id) on delete cascade,
 status text not null check (status in ('approved','rejected')),
 verified boolean not null default false,
 reviewed_at timestamptz not null default now()
);
create table public.hl_verification_requests (
 id uuid primary key default gen_random_uuid(), listing_id uuid not null references public.hl_listings(id) on delete cascade,
 requester_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 evidence_url text not null check (evidence_url ~ '^https://[^[:space:]]+$' and char_length(evidence_url)<=500),
 created_at timestamptz not null default now(), unique(listing_id,requester_id)
);
create table public.hl_saved (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 listing_id uuid not null references public.hl_listings(id) on delete cascade,
 primary key(user_id,listing_id)
);
create table public.hl_conversations (
 id uuid primary key default gen_random_uuid(),
 listing_id uuid not null references public.hl_listings(id) on delete cascade,
 buyer_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 seller_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), check(buyer_id<>seller_id), unique(listing_id,buyer_id,seller_id)
);
create table public.hl_messages (
 id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.hl_conversations(id) on delete cascade,
 sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 body text not null check (char_length(trim(body)) between 1 and 2000),
 created_at timestamptz not null default now()
);
create table public.hl_reports (
 id uuid primary key default gen_random_uuid(), listing_id uuid not null references public.hl_listings(id) on delete cascade,
 reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 reason text not null check (char_length(trim(reason)) between 1 and 500), created_at timestamptz not null default now(),
 unique(listing_id,reporter_id)
);
-- Entitlements are written only by a trusted server after verified payment.
create table public.hl_promotions (
 checkout_id text primary key, listing_id uuid not null references public.hl_listings(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null, created_at timestamptz not null default now()
);
create index hl_listings_state_category on public.hl_listings(state,category,created_at desc);
create index hl_listings_owner on public.hl_listings(owner_id);
create index hl_messages_conversation on public.hl_messages(conversation_id,created_at);
create index hl_conversations_seller on public.hl_conversations(seller_id);
create index hl_promotions_listing on public.hl_promotions(listing_id,expires_at);
alter table public.hl_admins enable row level security;
alter table public.hl_profiles enable row level security;
alter table public.hl_listings enable row level security;
alter table public.hl_reviews enable row level security;
alter table public.hl_verification_requests enable row level security;
alter table public.hl_saved enable row level security;
alter table public.hl_conversations enable row level security;
alter table public.hl_messages enable row level security;
alter table public.hl_reports enable row level security;
alter table public.hl_promotions enable row level security;
revoke all on public.hl_admins,public.hl_profiles,public.hl_listings,public.hl_reviews,public.hl_verification_requests,public.hl_saved,public.hl_conversations,public.hl_messages,public.hl_reports,public.hl_promotions from anon,authenticated;
grant select on public.hl_listings,public.hl_reviews to anon,authenticated;
grant select on public.hl_admins,public.hl_profiles,public.hl_verification_requests,public.hl_saved,public.hl_conversations,public.hl_messages,public.hl_reports to authenticated;
grant select (listing_id, expires_at) on public.hl_promotions to anon,authenticated;
grant insert (user_id,display_name),update(display_name) on public.hl_profiles to authenticated;
grant insert (title,category,state,city,price,description,image_path) on public.hl_listings to authenticated;
grant delete on public.hl_listings to authenticated;
grant insert(listing_id,status,verified),update(status,verified,reviewed_at) on public.hl_reviews to authenticated;
grant insert(listing_id,evidence_url) on public.hl_verification_requests to authenticated;
grant insert(listing_id),delete on public.hl_saved to authenticated;
grant insert(listing_id,seller_id) on public.hl_conversations to authenticated;
grant insert(conversation_id,body) on public.hl_messages to authenticated;
grant insert(listing_id,reason) on public.hl_reports to authenticated;
grant select,insert on public.hl_promotions to service_role;
-- Admin status is assigned out of band by the project owner, never by a browser user.
create policy admin_self on public.hl_admins for select to authenticated using (user_id=(select auth.uid()));
create policy profiles_read on public.hl_profiles for select to authenticated using (user_id=(select auth.uid()));
create policy profiles_insert on public.hl_profiles for insert to authenticated with check (user_id=(select auth.uid()));
create policy profiles_edit on public.hl_profiles for update to authenticated using (user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
-- Reviews contain no private review notes; public users see only approved decisions.
create policy public_approved_reviews on public.hl_reviews for select to anon,authenticated using(status='approved');
create policy admin_reviews on public.hl_reviews for select to authenticated using(exists(select 1 from public.hl_admins where user_id=(select auth.uid())));
create policy admin_review_insert on public.hl_reviews for insert to authenticated with check(exists(select 1 from public.hl_admins where user_id=(select auth.uid())));
create policy admin_review_update on public.hl_reviews for update to authenticated using(exists(select 1 from public.hl_admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.hl_admins where user_id=(select auth.uid())));
create policy public_approved_listings on public.hl_listings for select to anon,authenticated using(exists(select 1 from public.hl_reviews r where r.listing_id=hl_listings.id and r.status='approved'));
create policy owner_admin_read on public.hl_listings for select to authenticated using(owner_id=(select auth.uid()) or exists(select 1 from public.hl_admins where user_id=(select auth.uid())));
create policy owner_insert on public.hl_listings for insert to authenticated with check(owner_id=(select auth.uid()));
create policy owner_remove on public.hl_listings for delete to authenticated using(owner_id=(select auth.uid()));
create policy verification_read on public.hl_verification_requests for select to authenticated using(requester_id=(select auth.uid()) or exists(select 1 from public.hl_admins where user_id=(select auth.uid())));
create policy verification_insert on public.hl_verification_requests for insert to authenticated with check(requester_id=(select auth.uid()) and exists(select 1 from public.hl_listings l where l.id=hl_verification_requests.listing_id and l.owner_id=(select auth.uid())));
create policy saves_read on public.hl_saved for select to authenticated using(user_id=(select auth.uid()));
create policy saves_insert on public.hl_saved for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.hl_listings l where l.id=hl_saved.listing_id));
create policy saves_delete on public.hl_saved for delete to authenticated using(user_id=(select auth.uid()));
create policy conversation_read on public.hl_conversations for select to authenticated using((select auth.uid()) in (buyer_id,seller_id));
create policy conversation_start on public.hl_conversations for insert to authenticated with check(buyer_id=(select auth.uid()) and exists(select 1 from public.hl_listings l join public.hl_reviews r on r.listing_id=l.id and r.status='approved' where l.id=hl_conversations.listing_id and l.owner_id=hl_conversations.seller_id));
create policy message_read on public.hl_messages for select to authenticated using(exists(select 1 from public.hl_conversations c where c.id=hl_messages.conversation_id and (select auth.uid()) in(c.buyer_id,c.seller_id)));
create policy message_send on public.hl_messages for insert to authenticated with check(sender_id=(select auth.uid()) and exists(select 1 from public.hl_conversations c where c.id=hl_messages.conversation_id and (select auth.uid()) in(c.buyer_id,c.seller_id)));
create policy report_read on public.hl_reports for select to authenticated using(reporter_id=(select auth.uid()) or exists(select 1 from public.hl_admins where user_id=(select auth.uid())));
create policy report_insert on public.hl_reports for insert to authenticated with check(reporter_id=(select auth.uid()) and exists(select 1 from public.hl_listings l where l.id=hl_reports.listing_id));
create policy active_promotions on public.hl_promotions for select to anon,authenticated using(expires_at>now());
-- Public ad images are intentionally accessible by URL. Only signed-in owners can upload.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('habeshaloop-images','habeshaloop-images',true,5242880,array['image/jpeg','image/png','image/webp']);
create policy hl_image_upload on storage.objects for insert to authenticated with check(bucket_id='habeshaloop-images' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy hl_image_remove on storage.objects for delete to authenticated using(bucket_id='habeshaloop-images' and (storage.foldername(name))[1]=(select auth.uid())::text);
commit;
