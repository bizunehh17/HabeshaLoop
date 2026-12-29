-- Rollback-only synthetic accounts, no published ads, tickets or payment operations.
begin;
insert into auth.users(id) values('11110000-0000-4000-b000-000000001001'),('11110000-0000-4000-b000-000000001002');
insert into public.hl_admins values ('11110000-0000-4000-b000-000000001002');
set local role anon;
do $$begin
 begin perform public.hl_hub('mine'); raise exception 'anonymous access';exception when others then if sqlerrm<>'Sign in first' then raise;end if;end;
 if has_table_privilege('anon','hl_private.businesses','SELECT') then raise exception 'leak'; end if;
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','11110000-0000-4000-b000-000000001001',true);
do $$declare res jsonb;begin
 perform public.hl_hub('save','{"name":"Transaction Fixture","category":"Services","country":"ET","region":"Addis Ababa","city":"Addis Ababa","phone":"","website":"https://example.org","description":"Temporary private fixture","partner":true,"verified":true,"status":"approved","evidence":"Private note"}');
 perform public.hl_hub('subscribe','{"yes":true}');
 res:=public.hl_hub('mine');
 if res#>>'{profile,status}'<>'pending' or res#>>'{profile,verified}'<>'false' or res->>'subscribed'<>'true' then raise exception 'invalid owner state'; end if;
 if (public.hl_hub('browse')::text like '%Temporary private fixture%') then raise exception 'leak'; end if;
 begin perform public.hl_hub('admin');raise exception 'privilege escalation';exception when others then if sqlerrm<>'Admin only' then raise;end if;end;
 perform set_config('request.jwt.claim.sub','11110000-0000-4000-b000-000000001002',true);
 if public.hl_hub('mine')#>>'{profile,name}' is not null then raise exception 'other profile exposed';end if;
 perform public.hl_hub('admin');
 perform public.hl_hub('review',jsonb_build_object('id',res#>>'{profile,id}','revision',1,'status','rejected','verified',false,'founder',false));
 perform set_config('request.jwt.claim.sub','11110000-0000-4000-b000-000000001001',true);
 if public.hl_hub('mine')#>>'{profile,status}'<>'rejected' then raise exception 'review failed';end if;
 perform public.hl_hub('hide','{"revision":2}');
end$$;
select 'PASS' as private_hub;
rollback;
