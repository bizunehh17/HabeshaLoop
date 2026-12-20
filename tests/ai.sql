begin;
insert into auth.users(id) values('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb');
insert into public.hl_admins values('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa');
insert into public.hl_listings(id,owner_id,title,description,category,service_type,city,state)
values('cccccccc-cccc-4ccc-cccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','Math','Test','Education & Tutoring','Tutor','Frederick','MD');
insert into public.hl_reviews(listing_id,status) values ('cccccccc-cccc-4ccc-cccc-cccccccccccc','approved');
do $$ begin
 assert not has_function_privilege('authenticated','public.hl_ai_request(text,uuid,jsonb)','execute');
 assert not has_table_privilege('anon','public.hl_ai_usage','select');
 begin
 update public.hl_listings set category='Jobs' where id='cccccccc-cccc-4ccc-cccc-cccccccccccc';
 raise exception 'Tutor accepted outside education';
 exception when check_violation then null; end;
end $$;
set local role service_role;
do $$
declare
 a uuid:='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
 b uuid:='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
 d jsonb:='{"id":"cccccccc-cccc-4ccc-cccc-cccccccccccc","title":"Algebra","desc":"Tutoring","state":"MD","city":"Frederick","price":"","category":"Education & Tutoring","serviceType":"Tutor"}';
 r jsonb;
begin
 assert public.hl_ai_request('edit',b,d)->>'error'='owner';
 assert public.hl_ai_request('edit',a,d)->>'saved'='true';
 assert not exists(select from public.hl_reviews where listing_id=(d->>'id')::uuid);
 assert public.hl_ai_request('stats',b,'{}')->>'error'='admin';
 assert public.hl_ai_request('reserve',b,'{}')->>'error'='disabled';
 r:=public.hl_ai_request('stats',a,'{}')->'settings';
 perform public.hl_ai_request('settings',a,r||'{"enabled":true,"per_minute":1,"platform_day":1}'::jsonb);
 assert public.hl_ai_request('reserve',b,'{"length":99999}')->>'error'='length';
 r:=public.hl_ai_request('reserve',b,'{"length":20,"action":"generate"}');
 assert r?'id';
 perform public.hl_ai_request('finish',b,r||'{"outcome":"ok","tokens":20}'::jsonb);
 assert public.hl_ai_request('reserve',b,'{"length":20,"action":"chat"}')->>'error'='quota';
 assert public.hl_ai_request('reserve',a,'{"length":20,"action":"chat"}')->>'error'='quota';
 assert public.hl_ai_request('stats',a,'{}')->>'generated'='1';
end $$;
rollback;
