begin;
alter table public.hl_listings drop constraint if exists hl_listings_service_type_check;
alter table public.hl_listings add constraint hl_listings_service_type_check check (service_type is null or (category='Education & Tutoring' and service_type='Tutor') or (category='Professional Services' and service_type in ('Business Consulting','IT & Technology Consulting','Lawyers & Legal Services','Tax & Accounting','Financial Planning','Chiropractic Care','Massage Therapy','Men''s Hair Salons & Barbers','Women''s Hair Salons','Unisex Hair Salons','Mental Health Therapy','Physical Therapy','Occupational Therapy','Speech Therapy','Marriage & Family Counseling','Spiritual Counseling','Career Coaching','Other Professional Services')));
commit;
