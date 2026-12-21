-- Apply after checkout-concurrency.sql. Admission never touches the Stripe ledgers.
alter table public.hl_listings
  add column event_info jsonb,
  add column event_revision uuid,
  add column event_ends_at timestamptz,
  add column event_cancelled_at timestamptz;
alter table public.hl_reviews add column event_revision uuid;
-- Only existing moderators can insert or change a review through the existing RLS policies.
grant insert(event_revision),update(event_revision) on public.hl_reviews to authenticated;
grant insert(event_info) on public.hl_listings to authenticated;
create index hl_event_end on public.hl_listings(event_ends_at) where category='Events';

-- A deleted event leaves a cancellation in the attendee's wallet. No contact
-- information or check-in credentials are exposed by public listing reads.
create table hl_private.hl_event_tickets (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.hl_listings on delete set null,
  attendee uuid not null references auth.users on delete cascade,
  code text not null unique default upper(left(replace(gen_random_uuid()::text,'-',''),20)),
  booked_at timestamptz not null default clock_timestamp(),
  checked_at timestamptz, cancelled_at timestamptz,
  title text not null, city text not null, info jsonb not null,
  check (checked_at is null or cancelled_at is null)
);
alter table hl_private.hl_event_tickets enable row level security;
revoke all on hl_private.hl_event_tickets from public,anon,authenticated;
create policy no_direct_ticket_access on hl_private.hl_event_tickets as restrictive
  for all to anon,authenticated using(false) with check(false);
create unique index hl_event_single_seat on hl_private.hl_event_tickets(listing_id,attendee)
  where cancelled_at is null;
create index hl_event_wallet on hl_private.hl_event_tickets(attendee,booked_at desc);

create function hl_private.hl_validate_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  e jsonb:=new.event_info;
  starts timestamptz;
begin
  if tg_op='UPDATE' and old.event_info is not null then
    if old.event_cancelled_at is not null or old.event_ends_at<=clock_timestamp()
      or new.category<>'Events' then raise exception 'This event cannot be repurposed.'; end if;
    if (old.event_info,old.title,old.city,old.state) is distinct from (e,new.title,new.city,new.state)
      and exists(select from hl_private.hl_event_tickets where listing_id=old.id and cancelled_at is null)
      then raise exception 'Tickets have been issued. You can still edit the description.'; end if;
  end if;
  if new.category<>'Events' then
    if e is not null then raise exception 'Event details require the Events category.'; end if;
    return new;
  end if;
  if (jsonb_typeof(e)='object' and octet_length(e::text)<=3500
    and e - array['starts','ends','zone','venue','host','type','mode','capacity','url']='{}'::jsonb
    and jsonb_typeof(e->'venue')='string' and char_length(trim(e->>'venue')) between 1 and 180
    and jsonb_typeof(e->'host')='string' and char_length(trim(e->>'host')) between 1 and 100
    and (e->>'zone') in ('America/New_York','America/Chicago','America/Denver','America/Phoenix','America/Los_Angeles','America/Anchorage','Pacific/Honolulu','America/Adak','Africa/Addis_Ababa','UTC')
    and (e->>'type') in ('Music','Community','Faith','Food & drink','Arts & culture','Family','Business','Classes','Sports','Other')
    and (e->>'starts') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:00[.]000Z$'
    and (e->>'ends') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:00[.]000Z$'
    and case e->>'mode'
      when 'free' then (e->>'url') is null and new.price='Free'
        and jsonb_typeof(e->'capacity')='number'
        and (e->>'capacity') ~ '^[1-9][0-9]{0,4}$'
      when 'external' then (e->>'capacity') is null and char_length(trim(new.price)) between 1 and 50
        and length(e->>'url')<=1000 and (e->>'url') !~ '[[:space:][:cntrl:]]'
        and position(chr(92) in (e->>'url'))=0
        and (e->>'url') ~ '^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?[.])+[a-z]{2,63}/[^[:space:]]*$'
      when 'info' then (e->>'url') is null and (e->>'capacity') is null
      else false end) is not true then raise exception 'Invalid event or ticket details.'; end if;
  new.event_revision:=gen_random_uuid();
  starts:=(e->>'starts')::timestamptz;
  new.event_ends_at:=(e->>'ends')::timestamptz;
  if new.event_ends_at<=starts or new.event_ends_at<=clock_timestamp() then
    raise exception 'Choose an end time after the start and in the future.';
  end if;
  return new;
end $$;
revoke all on function hl_private.hl_validate_event() from public,anon,authenticated;
create trigger hl_validate_event before insert or update of category,event_info,title,city,state,price,description
on public.hl_listings for each row execute function hl_private.hl_validate_event();

-- A stale moderation tab must never approve a new ticket destination.
create function hl_private.hl_check_event_review() returns trigger
language plpgsql security definer set search_path='' as $revision$
declare
  revision uuid;
begin
  if new.status='approved' then
    select event_revision into revision from public.hl_listings where id=new.listing_id for update;
    if revision is distinct from new.event_revision then
      raise exception 'The event has changed. Refresh and review the latest details.';
    end if;
  end if;
  return new;
end $revision$;
revoke all on function hl_private.hl_check_event_review() from public,anon,authenticated;
create trigger hl_check_event_review before insert or update on public.hl_reviews
  for each row execute function hl_private.hl_check_event_review();

create or replace function hl_private.hl_is_visible(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select from public.hl_listings l join public.hl_reviews r on l.id=r.listing_id
    where l.id=target and r.status='approved' and not l.sandbox_only
    and (l.legacy_listing or (l.visible_from<=now() and l.visible_until>now()))
    and (l.event_revision is null or r.event_revision=l.event_revision)
    and l.event_cancelled_at is null and (l.event_ends_at is null or l.event_ends_at>now())
  )
$$;

-- Authorization comes from the JWT only. Lock the same listing for every
-- inventory mutation, including cancellation, owner edits and admission.
create function hl_private.hl_event_action(p_action text,p_listing uuid,p_value jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  ad public.hl_listings;
  ticket hl_private.hl_event_tickets;
  n integer; used integer; cap integer; response jsonb;
begin
  if actor is null and p_action is distinct from 'availability' then raise exception 'Sign in first.'; end if;
  if p_action='wallet' then
    select coalesce(jsonb_agg(jsonb_build_object('listing',t.listing_id,'title',t.title,'city',t.city,'info',t.info,
      'state',s.state,'code',case when s.state='Ready' then t.code end)
      order by (s.state='Ready') desc, t.booked_at desc),'[]'::jsonb) into response
    from hl_private.hl_event_tickets t left join public.hl_listings l on l.id=t.listing_id
    cross join lateral (select case when t.checked_at is not null then 'Checked in'
      when t.listing_id is null or l.event_cancelled_at is not null then 'Event cancelled'
      when l.event_ends_at<=clock_timestamp() then 'Ended' else 'Ready' end as state) s
    where t.attendee=actor and t.cancelled_at is null;
    return response;
  end if;
  if p_action='availability' then
    if not hl_private.hl_is_visible(p_listing) then return null; end if;
    select * into ad from public.hl_listings where id=p_listing;
  else
    select * into ad from public.hl_listings where id=p_listing for update;
  end if;
  if ad.event_info is null or ad.sandbox_only or ad.event_cancelled_at is not null then
    raise exception 'Event unavailable.';
  end if;
  if p_action in ('edit','cancel_event','summary','check_in') and ad.owner_id<>actor
    then raise exception 'Only the organizer can do that.'; end if;
  if p_action='cancel_event' then
    update public.hl_listings set event_cancelled_at=clock_timestamp() where id=ad.id;
    return '{"cancelled":true}'::jsonb;
  end if;
  if p_action='edit' then
    update public.hl_listings set title=p_value->>'title',city=p_value->>'city',state=p_value->>'state',
      price=p_value->>'price',description=p_value->>'desc',event_info=p_value->'event'
    where id=ad.id;
    -- Keep the previous decision tied to its old revision. Existing billing
    -- functions understand only approved or rejected, never an intermediate state.
    update public.hl_reviews set status='rejected',verified=false where listing_id=ad.id and status='approved';
    return '{"saved":true}'::jsonb;
  end if;
  if ad.event_info->>'mode'<>'free' then raise exception 'This event has no HabeshaLoop tickets.'; end if;
  cap:=(ad.event_info->>'capacity')::integer;
  if p_action='check_in' then
    if clock_timestamp() < (ad.event_info->>'starts')::timestamptz-interval '4 hours'
      or clock_timestamp()>=ad.event_ends_at then raise exception 'Check-in opens four hours before the event and closes at the end.'; end if;
    update hl_private.hl_event_tickets set checked_at=clock_timestamp()
    where listing_id=ad.id and code=upper(p_value->>'code') and checked_at is null and cancelled_at is null;
    if not found then raise exception 'Invalid, cancelled or already checked-in ticket.'; end if;
  end if;
  if p_action in ('summary','check_in','availability','reserve') then
    select count(*),count(checked_at) into n,used from hl_private.hl_event_tickets
      where listing_id=ad.id and cancelled_at is null;
    if p_action in ('summary','check_in') then return jsonb_build_object('capacity',cap,'booked',n,'used',used); end if;
    select * into ticket from hl_private.hl_event_tickets
      where listing_id=ad.id and attendee=actor and cancelled_at is null;
    if p_action='availability' then return jsonb_build_object('remaining',cap-n,'mine',ticket.id is not null); end if;
    if ad.event_ends_at<=clock_timestamp() or not hl_private.hl_is_visible(ad.id)
      or (not ad.legacy_listing and ad.visible_until<=clock_timestamp())
      then raise exception 'Reservations have closed.'; end if;
    if ticket.id is null then
      if n>=cap then raise exception 'Sold out. Check back in case a spot opens.'; end if;
      insert into hl_private.hl_event_tickets(listing_id,attendee,title,city,info)
        values(ad.id,actor,ad.title,ad.city||', '||ad.state,ad.event_info);
    end if;
    return '{"reserved":true}'::jsonb;
  elsif p_action='release' then
    update hl_private.hl_event_tickets set cancelled_at=clock_timestamp()
      where listing_id=ad.id and attendee=actor and code=p_value->>'code'
      and cancelled_at is null and checked_at is null and ad.event_ends_at>clock_timestamp();
    if not found then raise exception 'This ticket cannot be cancelled.'; end if;
    return '{"released":true}'::jsonb;
  end if;
  raise exception 'Unknown ticket action.';
end $$;
create function public.hl_event_action(p_action text,p_listing uuid default null,p_value jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
  select hl_private.hl_event_action(p_action,p_listing,p_value)
$$;
revoke all on function public.hl_event_action(text,uuid,jsonb),hl_private.hl_event_action(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hl_event_action(text,uuid,jsonb),hl_private.hl_event_action(text,uuid,jsonb) to anon,authenticated;
notify pgrst,'reload schema';

-- Check the term after acquiring the row lock. Transaction time can predate a concurrent fulfillment.
create or replace function public.hl_reserve_checkout(p_listing uuid,p_owner uuid,p_package text,p_live boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  l public.hl_listings;
  slot public.hl_checkout_slots;
  active boolean;
begin
  select * into l from public.hl_listings where id=p_listing and owner_id=p_owner for update;
  if not found or l.sandbox_only=p_live then return '{"error":"owner"}'; end if;
  if l.event_cancelled_at is not null or l.event_ends_at<=clock_timestamp() then return '{"error":"inactive"}'; end if;
  if p_live and not exists(select from public.hl_billing_control where enabled) then return '{"error":"disabled"}'; end if;
  if not exists(select from public.hl_reviews where listing_id=l.id and status='approved'
    and (l.event_revision is null or event_revision=l.event_revision))
    then return '{"error":"approval"}'; end if;
  active:=l.legacy_listing or coalesce(l.visible_until>clock_timestamp(),false);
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
