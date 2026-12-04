-- Who each phone call was from (functions/api/voice/lead.js).
--
-- The phone assistant now asks every caller whether they want cleaning
-- service, want to work for Gulf ProClean, or are calling about something
-- else. Customers are saved as before ('customer'); people asking about a job
-- are saved as 'job_applicant', with the kind of work they want in service,
-- their experience in size, when they can start in timing and where they
-- live in city. Salespeople and vendors are never saved. Older rows are all
-- customers.
--
-- Run once in the Neon console's SQL Editor, like the other migrations.
alter table phone_leads add column if not exists caller_type text not null default 'customer'
  check (caller_type in ('customer', 'job_applicant'));

create index if not exists phone_leads_caller_type_idx on phone_leads (caller_type, created_at desc);
