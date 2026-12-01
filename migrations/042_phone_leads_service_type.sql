-- Residential or commercial, for each phone lead (functions/api/voice/lead.js).
--
-- The phone assistant asks every caller whether they're calling about
-- residential or commercial service. Homes, Airbnbs and other vacation
-- rentals count as residential; offices, stores and other businesses as
-- commercial. Older rows are filled in from property_type.
--
-- Run once in the Neon console's SQL Editor, like the other migrations.
alter table phone_leads add column if not exists service_type text
  check (service_type is null or service_type in ('residential', 'commercial'));

update phone_leads
   set service_type = case when property_type in ('home', 'vacation_rental') then 'residential'
                           when property_type = 'business' then 'commercial' end
 where service_type is null and property_type in ('home', 'vacation_rental', 'business');

create index if not exists phone_leads_service_type_idx on phone_leads (service_type, created_at desc);
