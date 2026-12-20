-- Apply once after professional-service-types.sql. No access from browser roles.
begin;
create table public.hl_ai_config (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 provider text not null default 'openrouter' check(provider in ('openrouter','groq')),
 model text not null default 'openrouter/free' check(model ~ '^[a-zA-Z0-9_./:-]{1,120}$'),
 per_minute int not null default 3 check(per_minute between 1 and 30),
 per_day int not null default 20 check(per_day between 1 and 500),
 platform_day int not null default 50 check(platform_day between 1 and 50000),
 platform_month int not null default 1500 check(platform_month between 1 and 500000),
 input_chars int not null default 4000 check(input_chars between 500 and 10000),
 output_tokens int not null default 2000 check(output_tokens between 300 and 4000)
);
insert into public.hl_ai_config default values;
create table public.hl_ai_usage (
 id uuid primary key default gen_random_uuid(),
 actor uuid references auth.users(id) on delete set null,
 started timestamptz not null default clock_timestamp(),
 feature text not null, provider text not null, model text not null,
 outcome text not null default 'pending' check(outcome in ('pending','ok','blocked','failed')),
 tokens integer not null default 0
);
create index on public.hl_ai_usage(started);
create index on public.hl_ai_usage(actor,started);
alter table public.hl_ai_config enable row level security;
alter table public.hl_ai_usage enable row level security;
revoke all on public.hl_ai_config,public.hl_ai_usage from public,anon,authenticated;
grant select,update on public.hl_ai_config to service_role;
grant insert,select,update on public.hl_ai_usage to service_role;
grant select on public.hl_admins,public.hl_listings to service_role;
grant update(title,description,category,service_type,price,state,city) on public.hl_listings to service_role;
grant select,delete on public.hl_reviews to service_role;

create function public.hl_ai_request(op text, who uuid, payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare
 cfg public.hl_ai_config;
 ticket uuid;
 t timestamptz;
begin
 if who is null then raise exception 'Authentication required'; end if;
 if op='edit' then
   update public.hl_listings set title=payload->>'title',description=payload->>'desc',
     category=payload->>'category',service_type=payload->>'serviceType',price=payload->>'price',
     state=payload->>'state',city=payload->>'city'
     where id=(payload->>'id')::uuid and owner_id=who returning id into ticket;
   if not found then return '{"error":"owner"}'; end if;
   delete from public.hl_reviews where listing_id=ticket;
   return '{"saved":true}';
 end if;
 if op='finish' then
   update public.hl_ai_usage set outcome=payload->>'outcome',tokens=(payload->>'tokens')::int
    where id=(payload->>'id')::uuid and actor=who and outcome='pending';
   return '{}';
 end if;
 if op in ('stats','settings') then
   if not exists(select 1 from public.hl_admins where user_id=who) then return '{"error":"admin"}'; end if;
   if op='settings' then
     update public.hl_ai_config set enabled=(payload->>'enabled')::boolean,
      provider=payload->>'provider',model=payload->>'model',per_minute=(payload->>'per_minute')::int,
      per_day=(payload->>'per_day')::int,platform_day=(payload->>'platform_day')::int,
      platform_month=(payload->>'platform_month')::int,input_chars=(payload->>'input_chars')::int,
      output_tokens=(payload->>'output_tokens')::int;
   end if;
   select * into cfg from public.hl_ai_config;
   return (select jsonb_build_object('settings',to_jsonb(cfg),'total',count(*),
     'today',count(*) filter(where started>=current_date),
     'month',count(*) filter(where started>=date_trunc('month',now())),
     'active_month',count(distinct actor) filter(where started>=date_trunc('month',now())),
     'failed',count(*) filter(where outcome='failed' or (outcome='pending' and started<now()-interval '2 minutes')),
     'blocked',count(*) filter(where outcome='blocked'),'tokens',coalesce(sum(tokens),0),
     'generated',count(*) filter(where feature='generate' and outcome='ok'),
     'translations',count(*) filter(where feature='translate' and outcome='ok'),
     'features',(select jsonb_object_agg(feature,n) from (select feature,count(*) n from public.hl_ai_usage group by feature) s),
     'last',(select jsonb_build_object('result',outcome,'time',started) from public.hl_ai_usage
       where provider=cfg.provider and model=cfg.model order by started desc limit 1))
    from public.hl_ai_usage);
 end if;
 if op<>'reserve' or op is null then raise exception 'Unsupported operation'; end if;
 -- Serialize admission, including concurrent requests from different instances.
 select * into cfg from public.hl_ai_config for update;
 t:=clock_timestamp();
 if not cfg.enabled then return '{"error":"disabled"}'; end if;
 if (payload->>'length')::int>cfg.input_chars then return jsonb_build_object('error','length','limit',cfg.input_chars); end if;
 if (select count(*) from public.hl_ai_usage where actor=who and started>t-interval '1 minute')>=cfg.per_minute
 or (select count(*) from public.hl_ai_usage where actor=who and started>=date_trunc('day',t))>=cfg.per_day
 or (select count(*) from public.hl_ai_usage where started>=date_trunc('day',t))>=cfg.platform_day
 or (select count(*) from public.hl_ai_usage where started>=date_trunc('month',t))>=cfg.platform_month
 then return '{"error":"quota"}'; end if;
 update public.hl_ai_usage set actor=null where actor is not null and started<t-interval '35 days';
 insert into public.hl_ai_usage(actor,feature,provider,model) values(who,payload->>'action',cfg.provider,cfg.model) returning id into ticket;
 return jsonb_build_object('id',ticket,'settings',cfg);
end $$;
revoke all on function public.hl_ai_request(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hl_ai_request(text,uuid,jsonb) to service_role;
commit;
