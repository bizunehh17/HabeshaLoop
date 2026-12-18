begin;
alter table public.hl_listings add column if not exists service_type text;
alter table public.hl_listings add constraint hl_listings_service_type_check check (service_type is null or (category='Professional Services' and service_type in ('Business Consulting','IT & Technology Consulting','Lawyers & Legal Services','Tax & Accounting','Financial Planning','Chiropractic Care','Massage Therapy','Men''s Hair Salons & Barbers','Women''s Hair Salons','Unisex Hair Salons','Mental Health Therapy','Physical Therapy','Occupational Therapy','Speech Therapy','Marriage & Family Counseling','Spiritual Counseling','Career Coaching','Other Professional Services')));
grant insert(service_type) on public.hl_listings to authenticated;
create index if not exists hl_listings_service_type_idx on public.hl_listings(service_type) where service_type is not null;
commit;
-- Rollback-only regression test:
begin;
insert into auth.users(id,email) values('99999999-9999-4999-8999-999999999991','hl-service-qa@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999991',true);
insert into public.hl_listings(title,category,service_type,state,city,description) values('Temporary professional service QA','Professional Services','Marriage & Family Counseling','MD','Frederick','Temporary QA only');
do $$ begin
if not exists(select 1 from public.hl_listings where title='Temporary professional service QA' and service_type='Marriage & Family Counseling') then raise exception 'Service not saved';end if;
begin insert into public.hl_listings(title,category,service_type,state,city,description) values('Invalid QA','Catering','Massage Therapy','MD','Frederick','Invalid service type');raise exception 'Invalid category accepted';exception when check_violation then null;end;
end $$;
reset role;
rollback;
select 'Professional service type validation and authenticated posting passed; rolled back' as result;