-- Phone leads from the AI phone assistant (docs/voice-agent/,
-- functions/api/voice/lead.js).
--
-- At the end of a call the assistant sends one short structured summary of
-- what the caller asked for. Only that summary is kept: no audio, no full
-- transcript, so each row stays well under 2 KB and the table stays far
-- inside Neon's free plan.
--
-- call_id is the voice platform's call id. The unique index makes a repeated
-- save_lead call for the same call update the one row instead of adding a
-- second one.
--
-- Run once in the Neon console's SQL Editor, like the other migrations.
create table if not exists phone_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  platform text,
  call_id text,
  name text,
  callback_number text,
  caller_id text,
  city text,
  address text,
  property_type text check (property_type is null or property_type in ('home', 'business', 'vacation_rental', 'other')),
  service text,
  size text,
  frequency text check (frequency is null or frequency in ('one_time', 'weekly', 'biweekly', 'monthly', 'not_sure')),
  timing text,
  email text,
  notes text,
  summary text not null check (char_length(summary) <= 2000),
  email_status text
);

create unique index if not exists phone_leads_call_id_idx on phone_leads (platform, call_id) where call_id is not null and call_id <> '';
create index if not exists phone_leads_created_idx on phone_leads (created_at desc);
