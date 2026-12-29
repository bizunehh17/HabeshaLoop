-- Only use this with the disposable events CI cluster.
begin;
create table public.hl_admins(user_id uuid primary key);
create table public.hl_listing_payments(amount_cents integer,livemode boolean,status text);
create table public.hl_payment_ledger(amount_cents integer,livemode boolean,status text,currency text);
insert into public.hl_admins values('10000000-0000-4000-8000-000000000002');
insert into public.hl_listing_payments values (500,true,'paid'),(500,false,'paid'),(500,true,'refunded');
insert into public.hl_payment_ledger values (499,true,'paid','usd'),(999,false,'paid','usd');
\ir ../supabase/business-hub.sql
set role authenticated;
do $$
declare
 a text:='10000000-0000-4000-8000-000000000001';
 m text:='10000000-0000-4000-8000-000000000002';
 d jsonb:='{"name":"Offline business","category":"Restaurants","country":"US","region":"MD","city":"Frederick","description":"Isolated in CI only","phone":"","website":"https://example.org","evidence":"test-private","partner":true}';
 bid text;
 r jsonb;
begin
 perform set_config('test.actor',a,true);
 perform public.hl_hub('save',d);
 bid:=public.hl_hub('mine')#>>'{profile,id}';
 assert public.hl_hub('browse')='[]'::jsonb;
 perform set_config('test.actor',m,true);
 assert (public.hl_hub('admin')->>'revenue')::int=999;
 perform public.hl_hub('review',jsonb_build_object('status','approved','verified',true,'founder',true,'revision',1,'id',bid));
 perform public.hl_hub('publish','{"issue":"Example local newsletter"}');
 r:=public.hl_hub('browse')->0;
 assert r->>'name'='Offline business' and (r->>'verified')::boolean and (r->>'founder')::boolean;
 assert not r ?| array['owner','evidence','referrer'];
 perform public.hl_hub('view',jsonb_build_object('id',bid));
 perform set_config('test.actor',a,true);
 assert (public.hl_hub('mine')->>'views')::int=1;
 perform public.hl_hub('subscribe','{"yes":true}');
 assert public.hl_hub('mine')#>>'{issues,0,issue}'='Example local newsletter';
 perform public.hl_hub('save',d||'{"revision":2}');
 assert public.hl_hub('browse')='[]'::jsonb;
 assert public.hl_hub('mine')#>>'{profile,verified}'='false';
end$$;
rollback;
