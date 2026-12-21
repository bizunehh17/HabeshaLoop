-- One-time upgrade of the deployed promotion and listing ledgers.
-- The server switch starts closed. Only the service role can allocate checkout.
create table public.hl_billing_control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into public.hl_billing_control default values;
alter table public.hl_billing_control enable row level security;
revoke all on public.hl_billing_control from public, anon, authenticated;
grant select on public.hl_billing_control to service_role;

alter table public.hl_listings
  add column legacy_listing boolean not null default false,
  add column sandbox_only boolean not null default false,
  add column visible_from timestamptz,
  add column visible_until timestamptz,
  add constraint hl_listing_window check (
    (visible_from is null and visible_until is null) or
    (visible_from is not null and visible_until is not null and visible_until=visible_from+interval '720 hours')
  );
update public.hl_listings l set legacy_listing=true
where exists(select from public.hl_reviews r where r.listing_id=l.id and r.status='approved');
-- Owners have column-scoped INSERT on content only. Billing fields are server-owned.
revoke insert,update on public.hl_listings from anon,authenticated;
grant insert(title,category,service_type,state,city,price,description,image_path)
  on public.hl_listings to authenticated;

-- Keep immutable financial references when a customer removes an ad or account.
-- New references are checked under a listing lock in hl_bind_checkout.
alter table public.hl_listing_payments
  drop constraint hl_listing_payments_listing_id_fkey,
  drop constraint hl_listing_payments_status_check,
  add column updated_at timestamptz not null default clock_timestamp(),
  add constraint hl_listing_payments_status_check check(status in
    ('pending','paid','expired','refunded','partial_refund_review','disputed','dispute_lost','failed')),
  add constraint hl_listing_paid_check check(status<>'paid' or
    (payment_intent_id is not null and paid_at is not null));
create index hl_listing_owner_history on public.hl_listing_payments(owner_id,created_at desc);
create unique index hl_one_listing_checkout on public.hl_listing_payments(listing_id,livemode) where status='pending';
create policy listing_owner_history on public.hl_listing_payments for select to authenticated
  using(owner_id=(select auth.uid()));
grant select(listing_id,owner_id,amount_cents,status,livemode,created_at,published_at,expires_at)
  on public.hl_listing_payments to authenticated;

create table public.hl_checkout_slots (
  listing_id uuid not null references public.hl_listings(id) on delete cascade,
  livemode boolean not null,
  package text not null check(package in ('standard','featured','premium')),
  attempt uuid not null unique default gen_random_uuid(),
  checkout_id text unique,
  started_at timestamptz not null default clock_timestamp(),
  primary key(listing_id,livemode,package)
);
alter table public.hl_checkout_slots enable row level security;
revoke all on public.hl_checkout_slots from public, anon, authenticated;
grant select,insert,update,delete on public.hl_checkout_slots to service_role;

-- Shared public visibility check. The owner and moderator exceptions are separate.
create function hl_private.hl_is_visible(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select from public.hl_listings l join public.hl_reviews r on l.id=r.listing_id
    where l.id=target and r.status='approved' and not l.sandbox_only
    and (l.legacy_listing or (l.visible_from<=now() and l.visible_until>now()))
  )
$$;
create function hl_private.hl_owns_listing(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.hl_listings where id=target and owner_id=(select auth.uid()))
$$;
revoke all on function hl_private.hl_is_visible(uuid),hl_private.hl_owns_listing(uuid) from public,anon,authenticated;
grant execute on function hl_private.hl_is_visible(uuid) to anon,authenticated,service_role;
grant execute on function hl_private.hl_owns_listing(uuid) to authenticated;
drop policy public_approved_listings on public.hl_listings;
drop policy owner_admin_read on public.hl_listings;
create policy public_approved_listings on public.hl_listings for select to anon using(hl_private.hl_is_visible(id));
create policy member_listings on public.hl_listings for select to authenticated using(
  owner_id=(select auth.uid()) or exists(select from public.hl_admins where user_id=(select auth.uid()))
  or hl_private.hl_is_visible(id));
drop policy public_approved_reviews on public.hl_reviews;
drop policy admin_reviews on public.hl_reviews;
create policy public_approved_reviews on public.hl_reviews for select to anon using(hl_private.hl_is_visible(listing_id));
create policy member_reviews on public.hl_reviews for select to authenticated using(
  hl_private.hl_owns_listing(listing_id) or exists(select from public.hl_admins where user_id=(select auth.uid()))
  or hl_private.hl_is_visible(listing_id));
alter policy active_promotions on public.hl_promotions using (
  expires_at>now() and hl_private.hl_is_visible(listing_id)
  and hl_private.hl_is_live_promotion(checkout_id,listing_id,owner_id,expires_at));
alter policy conversation_start on public.hl_conversations with check (
  buyer_id=(select auth.uid()) and hl_private.hl_is_visible(listing_id)
  and exists(select from public.hl_listings l where l.id=hl_conversations.listing_id and l.owner_id=hl_conversations.seller_id)
);

create function public.hl_my_listing_history()
returns table(listing_id uuid,package text,amount_cents int,status text,livemode boolean,created_at timestamptz,
              published_at timestamptz,expires_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select p.listing_id,'standard'::text,p.amount_cents,p.status,p.livemode,p.created_at,p.published_at,p.expires_at
  from public.hl_listing_payments p where p.owner_id=(select auth.uid())
  order by p.created_at desc limit 250
$$;
revoke all on function public.hl_my_listing_history() from public,anon;
grant execute on function public.hl_my_listing_history() to authenticated;

-- The authenticated Edge Function passes the verified subject, never a client-supplied owner.
create function public.hl_reserve_checkout(p_listing uuid,p_owner uuid,p_package text,p_live boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  l public.hl_listings;
  slot public.hl_checkout_slots;
  active boolean;
begin
  select * into l from public.hl_listings where id=p_listing and owner_id=p_owner for update;
  if not found or l.sandbox_only=p_live then return '{"error":"owner"}'; end if;
  if p_live and not exists(select from public.hl_billing_control where enabled) then return '{"error":"disabled"}'; end if;
  if not exists(select from public.hl_reviews where listing_id=l.id and status='approved')
    then return '{"error":"approval"}'; end if;
  active:=l.legacy_listing or coalesce(l.visible_until>now() and l.visible_from<=now(),false);
  if p_package='standard' then
    if active then return '{"error":"active"}'; end if;
    if exists(select from public.hl_listing_payments where listing_id=l.id and livemode=p_live
                 and (status in ('disputed','partial_refund_review') or (status='paid' and published_at is null)))
      then return '{"error":"review"}'; end if;
  elsif p_package in ('featured','premium') then
    if not active then return '{"error":"inactive"}'; end if;
    if exists(select from public.hl_payment_ledger where listing_id=l.id and livemode=p_live and package=p_package
           and ((status='paid' and expires_at>now()) or status in ('disputed','partial_refund_review')))
      then return '{"error":"active"}'; end if;
  else return '{"error":"package"}'; end if;
  select * into slot from public.hl_checkout_slots where listing_id=l.id and livemode=p_live and package=p_package;
  if not found then
    insert into public.hl_checkout_slots(listing_id,livemode,package) values(l.id,p_live,p_package) returning * into slot;
  elsif slot.checkout_id is null and slot.started_at < now()-interval '2 hours' then
    -- An unbound Stripe session is never returned to a customer and expires in an hour.
    update public.hl_checkout_slots set attempt=gen_random_uuid(),started_at=clock_timestamp()
      where attempt=slot.attempt returning * into slot;
  end if;
  return to_jsonb(slot);
end $$;

create function public.hl_bind_checkout(p_attempt uuid,p_checkout text,p_owner uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare slot public.hl_checkout_slots;
begin
  select * into slot from public.hl_checkout_slots where attempt=p_attempt for update;
  if not found or not exists(select from public.hl_listings where id=slot.listing_id and owner_id=p_owner
     and sandbox_only<>slot.livemode) then return false; end if;
  if slot.checkout_id is not null then return slot.checkout_id=p_checkout; end if;
  if slot.package='standard' then
    insert into public.hl_listing_payments(checkout_id,listing_id,owner_id,livemode)
      values(p_checkout,slot.listing_id,p_owner,slot.livemode);
  else
    insert into public.hl_payment_ledger(checkout_id,listing_id,owner_id,livemode,package,amount_cents)
      values(p_checkout,slot.listing_id,p_owner,slot.livemode,slot.package,case when slot.package='featured' then 499 else 999 end);
  end if;
  update public.hl_checkout_slots set checkout_id=p_checkout where attempt=p_attempt;
  return true;
end $$;

-- Serialize replay, entitlement creation and revocation in a single transaction.
create function public.hl_apply_listing_event(p_event text,p_checkout text,p_live boolean,p_expected timestamptz,
                                             p_status text,p_paid timestamptz,p_intent text)
returns text language plpgsql security invoker set search_path='' as $$
declare
  pay public.hl_listing_payments;
  started timestamptz;
  window_start timestamptz;
  window_end timestamptz;
begin
  insert into public.hl_listing_payment_events(event_id,livemode) values(p_event,p_live)
    on conflict(event_id) do nothing;
  if not found then return 'duplicate'; end if;
  select * into strict pay from public.hl_listing_payments where checkout_id=p_checkout and livemode=p_live for update;
  if pay.updated_at is distinct from p_expected then raise exception 'Concurrent update'; end if;
  if pay.payment_intent_id is not null and p_intent is distinct from pay.payment_intent_id
    then raise exception 'Intent changed'; end if;
  if (pay.status in ('refunded','dispute_lost') and p_status not in ('refunded','dispute_lost'))
    or (pay.paid_at is not null and p_status in ('pending','expired','failed'))
    or (pay.status in ('expired','failed') and p_status in ('pending','paid'))
    then return 'ignored'; end if;
  perform 1 from public.hl_listings where id=pay.listing_id and owner_id=pay.owner_id and sandbox_only<>p_live for update;
  if found and p_status='paid' and pay.published_at is null and
      exists(select from public.hl_reviews where listing_id=pay.listing_id and status='approved') then
    started:=clock_timestamp();
  end if;
  update public.hl_listing_payments set status=p_status,paid_at=coalesce(paid_at,p_paid),
    payment_intent_id=coalesce(payment_intent_id,p_intent),published_at=coalesce(published_at,started),
    expires_at=coalesce(expires_at,started+interval '720 hours'),updated_at=clock_timestamp()
    where checkout_id=p_checkout;
  -- Recompute instead of wiping out a newer renewal on a late refund.
  select published_at,expires_at into window_start,window_end from public.hl_listing_payments
    where listing_id=pay.listing_id and owner_id=pay.owner_id and livemode=p_live and status='paid'
    order by published_at desc limit 1;
  update public.hl_listings set visible_from=window_start,visible_until=window_end
    where id=pay.listing_id and owner_id=pay.owner_id and sandbox_only<>p_live and not legacy_listing;
  if p_status<>'pending' then delete from public.hl_checkout_slots where checkout_id=p_checkout; end if;
  return 'applied';
end $$;

create function hl_private.hl_release_promotion_slot() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.status<>'pending' then delete from public.hl_checkout_slots where checkout_id=new.checkout_id; end if;
  return new;
end $$;
create trigger hl_release_promotion_slot after update on public.hl_payment_ledger
  for each row execute function hl_private.hl_release_promotion_slot();

revoke all on function public.hl_reserve_checkout(uuid,uuid,text,boolean),
  public.hl_bind_checkout(uuid,text,uuid),public.hl_apply_listing_event(text,text,boolean,timestamptz,text,timestamptz,text)
  from public,anon,authenticated;
grant execute on function public.hl_reserve_checkout(uuid,uuid,text,boolean),
  public.hl_bind_checkout(uuid,text,uuid),public.hl_apply_listing_event(text,text,boolean,timestamptz,text,timestamptz,text)
  to service_role;

-- If an edit invalidated approval while the customer was at Stripe, retain the
-- payment privately. Only a moderator's fresh approval starts the first term.
create function hl_private.hl_start_held_term() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  l public.hl_listings;
  started timestamptz;
begin
  if new.status<>'approved' then return new; end if;
  if auth.uid() is not null and not exists(select from public.hl_admins where user_id=auth.uid())
    then raise exception 'Moderator required'; end if;
  select * into strict l from public.hl_listings where id=new.listing_id for update;
  if l.legacy_listing then return new; end if;
  started:=clock_timestamp();
  update public.hl_listing_payments set published_at=started,expires_at=started+interval '720 hours',updated_at=started
    where listing_id=l.id and owner_id=l.owner_id and livemode<>l.sandbox_only and status='paid' and published_at is null;
  if found then
    update public.hl_listings set visible_from=started,visible_until=started+interval '720 hours' where id=l.id;
  end if;
  return new;
end $$;
revoke all on function hl_private.hl_start_held_term() from public,anon,authenticated;
create trigger hl_start_held_term after insert or update on public.hl_reviews
  for each row execute function hl_private.hl_start_held_term();
