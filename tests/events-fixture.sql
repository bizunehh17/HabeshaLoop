-- Disposable CI database only. Fails on an existing Supabase installation.
create schema auth;
create schema hl_private;
create role authenticated;
create role anon;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
create table auth.users(id uuid primary key);
create table public.hl_listings(id uuid primary key,owner_id uuid not null references auth.users,title text not null,
  category text not null, city text, state text, price text, description text,sandbox_only boolean default false,
  legacy_listing boolean default false,visible_from timestamptz,visible_until timestamptz);
create table public.hl_reviews(listing_id uuid primary key,status text,verified boolean default false);
create table public.hl_checkout_slots(listing_id uuid,livemode boolean,package text,checkout_id text,started_at timestamptz,attempt uuid);
grant usage on schema hl_private to authenticated,anon;
\ir ../supabase/event-tickets.sql
insert into auth.users select ('10000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid from generate_series(1,5) i;
insert into hl_listings(id,owner_id,title,category,city,state,price,visible_from,visible_until,event_info)
values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Private fixture','Events','Frederick','MD','Free',now()-interval '1 day',now()+interval '29 days',
jsonb_build_object('venue','Hall A','host','Organizer','mode','free','type','Music','capacity',1,'zone','America/New_York',
'starts',to_char((now() at time zone 'UTC')+interval '1 hour','YYYY-MM-DD"T"HH24:MI:00.000"Z"'),
'ends',to_char((now() at time zone 'UTC')+interval '2 hours','YYYY-MM-DD"T"HH24:MI:00.000"Z"')));
insert into hl_reviews(listing_id,status,event_revision) select id,'approved',event_revision from hl_listings;
