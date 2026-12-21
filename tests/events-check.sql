-- Run against the ephemeral database built by events-fixture.sql only.
set role anon;
do $$
begin
  assert hl_event_action('availability','20000000-0000-4000-8000-000000000001')->>'remaining'='1';
  begin perform hl_event_action('wallet');raise exception 'guest wallet allowed';
  exception when others then assert sqlerrm='Sign in first.'; end;
  assert not has_table_privilege('anon','hl_private.hl_event_tickets','select');
end $$;
reset role;
begin;
do $$
declare
  eid uuid:='20000000-0000-4000-8000-000000000001';
  owner_id uuid:='10000000-0000-4000-8000-000000000001';
  buyer uuid:='10000000-0000-4000-8000-000000000002';
  other_id uuid:='10000000-0000-4000-8000-000000000003';
  t jsonb; orig jsonb;
begin
  select event_info into orig from hl_listings where id=eid;
  begin update hl_listings set price='$15',event_info=(orig-'capacity')||'{"mode":"external","url":"javascript:alert(1)"}'::jsonb where id=eid;
    raise exception 'bad url accepted';exception when others then assert sqlerrm='Invalid event or ticket details.';end;
  update hl_listings set sandbox_only=true where id=eid;
  perform set_config('test.actor',buyer::text,true);
  begin perform hl_event_action('reserve',eid);raise exception 'sandbox reservation';
    exception when others then assert sqlerrm='Event unavailable.';end;
  update hl_listings set sandbox_only=false,visible_until=null where id=eid;
  begin perform hl_event_action('reserve',eid);raise exception 'unpaid reservation';
    exception when others then assert sqlerrm='Reservations have closed.';end;
  update hl_listings set visible_until=now()+interval '29 days' where id=eid;
  update hl_reviews set status='rejected' where listing_id=eid;
  begin perform hl_event_action('reserve',eid);raise exception 'unreviewed reservation';
    exception when others then assert sqlerrm='Reservations have closed.';end;
  update hl_reviews set status='approved' where listing_id=eid;
  set local role authenticated;
  assert not has_table_privilege('authenticated','hl_private.hl_event_tickets','select');
  perform hl_event_action('reserve',eid);
  perform hl_event_action('reserve',eid);
  assert jsonb_array_length(hl_event_action('wallet'))=1;
  t:=hl_event_action('wallet')->0;
  assert length(t->>'code')=20;
  perform set_config('test.actor',other_id::text,true);
  assert hl_event_action('wallet')='[]'::jsonb;
  begin perform hl_event_action('reserve',eid);raise exception 'oversold';
    exception when others then assert sqlerrm like 'Sold out%';end;
  begin perform hl_event_action('release',eid,t);raise exception 'foreign release';
    exception when others then assert sqlerrm='This ticket cannot be cancelled.';end;
  begin perform hl_event_action('check_in',eid,t);raise exception 'foreign checkin';
    exception when others then assert sqlerrm like 'Only the organizer%';end;
  perform set_config('test.actor',buyer::text,true);
  perform hl_event_action('release',eid,t);
  assert hl_event_action('wallet')='[]'::jsonb;
  perform set_config('test.actor',other_id::text,true);
  perform hl_event_action('reserve',eid);
  perform set_config('test.actor',owner_id::text,true);
  begin perform hl_event_action('check_in',eid,t);raise exception 'cancelled ticket admitted';
    exception when others then assert sqlerrm like 'Invalid, cancelled%';end;
  reset role;
  update hl_listings set visible_until=now()-interval '1 hour' where id=eid;
  assert not hl_private.hl_is_visible(eid);
  perform set_config('test.actor',other_id::text,true);
  t:=hl_event_action('wallet')->0;
  assert t->>'state'='Ready';
  perform set_config('test.actor',owner_id::text,true);
  assert hl_event_action('check_in',eid,t)->>'used'='1';
  begin perform hl_event_action('check_in',eid,t);raise exception 'replay';
    exception when others then assert sqlerrm like 'Invalid, cancelled%';end;
  begin update hl_listings set title='switched' where id=eid;raise exception 'switched';
    exception when others then assert sqlerrm like 'Tickets have been issued%';end;
  perform hl_event_action('cancel_event',eid);
  assert not hl_private.hl_is_visible(eid);
  assert hl_reserve_checkout(eid,owner_id,'standard',true)->>'error'='inactive';
end $$;
rollback;
begin;
do $$
declare
  eid uuid:='20000000-0000-4000-8000-000000000001';
  e jsonb;
begin
  perform set_config('test.actor','10000000-0000-4000-8000-000000000001',true);
  select (event_info-'capacity')||'{"mode":"external","url":"https://organizer.example.com/tickets"}'::jsonb into e from hl_listings where id=eid;
  perform hl_event_action('edit',eid,jsonb_build_object('event',e,'title','Film','desc','Matinee','price','$20','state','MD','city','Frederick'));
  assert not hl_private.hl_is_visible(eid);
  assert exists(select from hl_reviews where listing_id=eid and status='rejected');
  begin update hl_reviews set status='approved' where listing_id=eid;
    raise exception 'stale approval';exception when others then assert sqlerrm like 'The event has changed%';end;
  update hl_reviews set status='approved',event_revision=(select event_revision from hl_listings where id=eid)
    where listing_id=eid;
  assert hl_private.hl_is_visible(eid);
  begin perform hl_event_action('reserve',eid);raise exception 'external ticket issued';
    exception when others then assert sqlerrm like 'This event has no HabeshaLoop tickets%';end;
end $$;
rollback;
begin;
do $$
declare
  eid uuid:='20000000-0000-4000-8000-000000000001';
  buyer uuid:='10000000-0000-4000-8000-000000000002';
begin
  perform set_config('test.actor',buyer::text,true);
  perform hl_event_action('reserve',eid);
  begin perform hl_event_action('cancel_event',eid);raise exception 'foreign cancellation';
    exception when others then assert sqlerrm like 'Only the organizer%';end;
  perform set_config('test.actor','10000000-0000-4000-8000-000000000001',true);
  perform hl_event_action('cancel_event',eid);
  perform set_config('test.actor',buyer::text,true);
  assert hl_event_action('wallet')->0->>'state'='Event cancelled';
  assert hl_event_action('wallet')->0->>'code' is null;
  assert hl_event_action('availability',eid) is null;
end $$;
rollback;
