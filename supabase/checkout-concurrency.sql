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
  if p_live and not exists(select from public.hl_billing_control where enabled) then return '{"error":"disabled"}'; end if;
  if not exists(select from public.hl_reviews where listing_id=l.id and status='approved')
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
