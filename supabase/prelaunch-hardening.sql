-- Applied on HabeshaLoop on 2026-12-17; for new environments only.
begin;
create index if not exists hl_conversations_buyer_idx on public.hl_conversations(buyer_id);
create index if not exists hl_messages_sender_idx on public.hl_messages(sender_id);
create index if not exists hl_promotions_owner_idx on public.hl_promotions(owner_id);
create index if not exists hl_reports_reporter_idx on public.hl_reports(reporter_id);
create index if not exists hl_saved_listing_idx on public.hl_saved(listing_id);
create index if not exists hl_verifications_requester_idx on public.hl_verification_requests(requester_id);
create index if not exists hl_listings_image_idx on public.hl_listings(image_path) where image_path is not null;
drop policy if exists hl_image_read on storage.objects;
drop policy if exists hl_image_read_approved_anon on storage.objects;
create policy hl_image_read on storage.objects for select to authenticated using (
 bucket_id='habeshaloop-images' and (
 (storage.foldername(name))[1]=(select auth.uid())::text
 or exists(select 1 from public.hl_admins where user_id=(select auth.uid()))
 or exists(select 1 from public.hl_listings l where l.image_path=storage.objects.name and exists(select 1 from public.hl_reviews r where r.listing_id=l.id and r.status='approved'))
 )
);
create policy hl_image_read_approved_anon on storage.objects for select to anon using (
bucket_id='habeshaloop-images' and exists(select 1 from public.hl_listings l join public.hl_reviews r on r.listing_id=l.id and r.status='approved' where l.image_path=storage.objects.name)
);
alter policy owner_insert on public.hl_listings with check (owner_id=(select auth.uid()) and (image_path is null or split_part(image_path,'/',1)=owner_id::text));
update storage.buckets set public=false where id='habeshaloop-images';
commit;
