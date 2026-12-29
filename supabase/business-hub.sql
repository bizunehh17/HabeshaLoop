-- Separate from ads: profile changes cannot grant ad visibility or promotions.
create table hl_private.businesses(
 id uuid primary key default gen_random_uuid(),
 owner uuid unique not null references auth.users on delete cascade,
 name text not null check(length(name) between 2 and 100),
 category text not null check(length(category) between 2 and 50),
 country text not null check(country = any(string_to_array('US ET ER CA GB AU DE SE NO NL CH IT FR DK FI BE IE AT NZ KE SD UG ZA RW DJ EG AE SA QA IL IN JP KR GH NG TZ BR MX ES PT GR TR CN KW BH OM IS LU AT ZM SS SO',' '))),
 region text not null check(length(region) between 1 and 60),
 city text not null check(length(city) between 1 and 70),
 description text not null check(length(description) between 15 and 800),
 website text not null check(length(website)<=250 and (website='' or website ~ '^https://[A-Za-z0-9.-]+[.][a-zA-Z]{2,}(/[^[:space:]]*)?$')),
 phone text not null check(phone='' or phone ~ '^[+]?[0-9 ()-]{7,24}$'),
 check(website<>'' or phone<>''),
 check(phone='' or length(regexp_replace(phone,'[^0-9]','','g')) between 7 and 15),
 check(country<>'US' or region=any(string_to_array('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY',' '))),
 evidence text not null check(length(evidence)<=300),
 partner boolean not null,
 referrer uuid references hl_private.businesses on delete set null,
 status text not null default 'pending' check(status in ('pending','approved','rejected','hidden')),
 verified boolean not null default false, founder boolean not null default false,
 revision int not null default 1, changed timestamptz not null default now()
);
create index on hl_private.businesses(referrer);
create table hl_private.loop_readers(reader uuid primary key references auth.users on delete cascade);
create table hl_private.loop_issues(id bigint generated always as identity primary key, issue text not null check(length(issue) between 10 and 2000), posted timestamptz default now());
-- Approximate aggregate interactions. No IPs, search terms, cookies or visitor IDs.
create table hl_private.loop_counts(day date, subject uuid, action text, hits bigint default 1, primary key(day,subject,action));
alter table hl_private.businesses enable row level security;
alter table hl_private.loop_readers enable row level security;
alter table hl_private.loop_issues enable row level security;
alter table hl_private.loop_counts enable row level security;
revoke all on hl_private.businesses,hl_private.loop_readers,hl_private.loop_issues,hl_private.loop_counts from public,anon,authenticated;

create function hl_private.hub(op text, v jsonb) returns jsonb
language plpgsql security definer set search_path='' as $hub$
declare
 actor uuid:=auth.uid();
 bid uuid;
 b hl_private.businesses;
 totals jsonb;
 subscribed boolean;
begin
 if op='browse' then
   return (select coalesce(jsonb_agg(to_jsonb(t) order by t.name),'[]'::jsonb) from
   (select id,name,category,country,region,city,description,website,phone,verified,founder
     from hl_private.businesses where status='approved' order by name,id
     limit 200 offset greatest(0,(v->>'offset')::int)) t);
 end if;
 if op in ('visit','search','view','contact') then
   bid:='00000000-0000-0000-0000-000000000000';
   if op in ('view','contact') then
     bid:=(v->>'id')::uuid;
     if not exists(select 1 from hl_private.businesses where id=bid and status='approved' and owner is distinct from actor) then return 'false'; end if;
   end if;
   insert into hl_private.loop_counts as c(day,subject,action) values(current_date,bid,op)
     on conflict(day,subject,action) do update set hits=c.hits+1;
   return 'true';
 end if;
 if actor is null then raise exception 'Sign in first'; end if;
 if op='subscribe' then
   if (v->>'yes')::boolean then insert into hl_private.loop_readers values(actor) on conflict do nothing;
   else delete from hl_private.loop_readers where reader=actor; end if;
   return 'true';
 end if;
 if op='mine' then
   select * into b from hl_private.businesses where owner=actor;
   subscribed:=exists(select from hl_private.loop_readers where reader=actor);
   return jsonb_build_object('profile',to_jsonb(b)-'referrer'-'owner',
     'subscribed',subscribed,'issues',case when subscribed then (select jsonb_agg(t) from
     (select posted,issue from hl_private.loop_issues order by id desc limit 10)t) end,
     'referrals',(select count(*) from hl_private.businesses where referrer=b.id and status='approved'),
     'views',(select coalesce(sum(hits),0) from hl_private.loop_counts where subject=b.id and action='view' and day>=current_date-29),
     'contacts',(select coalesce(sum(hits),0) from hl_private.loop_counts where subject=b.id and action='contact' and day>=current_date-29));
 end if;
 if op='hide' then
   update hl_private.businesses set status='hidden',revision=revision+1,changed=now() where owner=actor and revision=(v->>'revision')::int;
   if not found then raise exception 'Refresh and try again'; end if;
   return 'true';
 end if;
 if op='save' then
   if v->>'category' is null or v->>'category' not in ('Restaurants','Catering','Event Planning','Event Vendors','Real Estate','Businesses','Services','Home Services','Personal Care','Childcare & Caregiving','Professional Services','Education & Tutoring','Transportation') then raise exception 'Choose a business category'; end if;
   insert into hl_private.businesses as a(owner,name,category,country,region,city,description,website,phone,evidence,partner,referrer)
    values(actor,trim(v->>'name'),v->>'category',v->>'country',trim(v->>'region'),trim(v->>'city'),trim(v->>'description'),trim(v->>'website'),trim(v->>'phone'),trim(v->>'evidence'),(v->>'partner')::boolean,
      (select id from hl_private.businesses where id::text=v->>'ref' and status='approved' and owner<>actor))
   on conflict(owner) do update set name=excluded.name,category=excluded.category,country=excluded.country,region=excluded.region,city=excluded.city,
     description=excluded.description,website=excluded.website,phone=excluded.phone,evidence=excluded.evidence,partner=excluded.partner,
     status='pending',verified=false,founder=false,changed=now(),revision=a.revision+1 where a.revision=(v->>'revision')::int;
   if not found then raise exception 'Profile changed. Reopen the dashboard'; end if;
   return 'true';
 end if;
 if not exists(select 1 from public.hl_admins where user_id=actor) then raise exception 'Admin only'; end if;
 if op='publish' then
   insert into hl_private.loop_issues(issue) values(trim(v->>'issue'));return 'true';
 end if;
 if op='review' then
   update hl_private.businesses set status=v->>'status',
    verified=v->>'status'='approved' and evidence<>'' and (v->>'verified')::boolean,
    founder=v->>'status'='approved' and partner and (v->>'founder')::boolean,
    revision=revision+1,changed=now()
    where id=(v->>'id')::uuid and revision=(v->>'revision')::int and status<>'hidden'
       and v->>'status' in ('approved','rejected') and owner<>actor;
   if not found then raise exception 'Cannot review this revision or your own business'; end if;
   return 'true';
 end if;
 if op='admin' then
   select jsonb_object_agg(t.action,t.n) into totals from
      (select action,sum(hits) n from hl_private.loop_counts where day>=current_date-29 group by action)t;
   return jsonb_build_object('counts',totals,'readers',(select count(*) from hl_private.loop_readers),
    'revenue',(select coalesce(sum(amount_cents),0) from public.hl_listing_payments where livemode and status='paid')+
              (select coalesce(sum(amount_cents),0) from public.hl_payment_ledger where livemode and status='paid' and currency='usd'),
    'queue',(select jsonb_agg(to_jsonb(t)-'referrer'-'owner'||jsonb_build_object('self',t.owner=actor)) from
     (select * from hl_private.businesses where status<>'hidden' order by (status='pending') desc,changed desc,id limit 50 offset greatest(0,(v->>'offset')::int))t));
 end if;
 raise exception 'Unknown action';
end $hub$;
create function public.hl_hub(op text, v jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
 select hl_private.hub(op,v)
$$;
revoke all on function public.hl_hub(text,jsonb),hl_private.hub(text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_hub(text,jsonb),hl_private.hub(text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
