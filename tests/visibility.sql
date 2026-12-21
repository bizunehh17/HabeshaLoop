-- Run with a migration owner. Everything is transaction-local and rolled back.
begin;
do $$
declare
  who uuid:=gen_random_uuid();
  ad uuid:=gen_random_uuid();
  receipt text:='cs_test_'||gen_random_uuid();
  event text:='fixture_'||gen_random_uuid();
  slot jsonb;
  pay public.hl_listing_payments;
begin
  if has_column_privilege('authenticated','public.hl_listings','legacy_listing','insert')
     or has_column_privilege('authenticated','public.hl_listings','visible_until','update')
     or has_column_privilege('authenticated','public.hl_listings','sandbox_only','insert')
     or has_table_privilege('authenticated','public.hl_billing_control','update')
     or has_function_privilege('authenticated','public.hl_reserve_checkout(uuid,uuid,text,boolean)','execute')
     or has_function_privilege('anon','public.hl_apply_listing_event(text,text,bool,timestamptz,text,timestamptz,text)','execute')
     or has_column_privilege('authenticated','public.hl_listing_payments','payment_intent_id','select')
    then raise exception 'Privileged billing access'; end if;
  insert into auth.users(id) values(who);
  insert into public.hl_listings(id,owner_id,title,category,state,city,description,sandbox_only)
    values(ad,who,'Transaction-only fixture','Community','MD','Frederick','Private',true);
  if public.hl_reserve_checkout(ad,who,'standard',false)->>'error' is distinct from 'approval'
    then raise exception 'Approval missing'; end if;
  insert into public.hl_reviews(listing_id,status) values(ad,'approved');
  if hl_private.hl_is_visible(ad) or public.hl_reserve_checkout(ad,gen_random_uuid(),'standard',false)->>'error'<>'owner'
     or public.hl_reserve_checkout(ad,who,'standard',true)->>'error'<>'owner'
    then raise exception 'Isolation failed'; end if;
  slot:=public.hl_reserve_checkout(ad,who,'standard',false);
  if slot->>'attempt' is null or slot is distinct from public.hl_reserve_checkout(ad,who,'standard',false)
    then raise exception 'Checkout replay'; end if;
  if not public.hl_bind_checkout((slot->>'attempt')::uuid,receipt,who)
     or not public.hl_bind_checkout((slot->>'attempt')::uuid,receipt,who)
    then raise exception 'Binding'; end if;
  select * into strict pay from public.hl_listing_payments where checkout_id=receipt;
  perform public.hl_apply_listing_event(event,receipt,false,pay.updated_at,'expired',null,null);
  if exists(select from public.hl_checkout_slots where listing_id=ad)
     or hl_private.hl_is_visible(ad) then raise exception 'Expiry'; end if;
  slot:=public.hl_reserve_checkout(ad,who,'standard',false);
  receipt:='cs_test_'||gen_random_uuid();
  perform public.hl_bind_checkout((slot->>'attempt')::uuid,receipt,who);
  select * into strict pay from public.hl_listing_payments where checkout_id=receipt;
  update public.hl_reviews set status='rejected' where listing_id=ad;
  perform public.hl_apply_listing_event(event||'2',receipt,false,pay.updated_at,'paid',now(),'fixture_'||ad);
  if public.hl_apply_listing_event(event||'2',receipt,false,pay.updated_at,'paid',now(),'fixture_'||ad)<>'duplicate'
    or exists(select from public.hl_listings where id=ad and visible_from is not null)
    then raise exception 'Payment pending reapproval'; end if;
  update public.hl_reviews set status='approved' where listing_id=ad;
  select * into strict pay from public.hl_listing_payments where checkout_id=receipt;
  if pay.expires_at-pay.published_at is distinct from interval '720 hours'
     or public.hl_reserve_checkout(ad,who,'standard',false)->>'error' is distinct from 'active'
     or hl_private.hl_is_visible(ad) then raise exception 'Bad term or sandbox data visible'; end if;
  perform public.hl_apply_listing_event(event||'3',receipt,false,pay.updated_at,'disputed',pay.paid_at,pay.payment_intent_id);
  if public.hl_reserve_checkout(ad,who,'standard',false)->>'error' is distinct from 'review'
    then raise exception 'Dispute'; end if;
  select * into strict pay from public.hl_listing_payments where checkout_id=receipt;
  perform public.hl_apply_listing_event(event||'4',receipt,false,pay.updated_at,'paid',pay.paid_at,pay.payment_intent_id);
  if (select visible_until from public.hl_listings where id=ad) is distinct from pay.expires_at
    then raise exception 'Won dispute restarted the term'; end if;
  select * into strict pay from public.hl_listing_payments where checkout_id=receipt;
  perform public.hl_apply_listing_event(event||'5',receipt,false,pay.updated_at,'refunded',pay.paid_at,pay.payment_intent_id);
  select * into strict pay from public.hl_listing_payments where checkout_id=receipt;
  if public.hl_apply_listing_event(event||'6',receipt,false,pay.updated_at,'paid',pay.paid_at,pay.payment_intent_id)<>'ignored'
     or exists(select from public.hl_listings where id=ad and visible_until is not null)
    then raise exception 'Refund reversed by late event'; end if;
end $$;
select 'All authorization and lifecycle assertions passed' result;
rollback;
