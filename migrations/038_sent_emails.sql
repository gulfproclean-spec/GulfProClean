-- One row per attempt to email someone outside the business through Resend
-- or Brevo (today: the Contact Us thank-you). It answers "which service sent
-- this?" and is what functions/_lib/email-log.js counts to keep both
-- services on their FREE plans: once Resend's free allowance is nearly used,
-- the site sends through Brevo instead, and when both are nearly used it
-- sends nothing rather than risk a charge.
--
-- provider: resend | brevo | none (none = not sent: both free limits reached,
--           or neither service configured) | gmail (the "upgrade your plan"
--           alert to the business inbox, sent when both limits are reached)
-- status:   sent       the service accepted it (provider_message_id is its id)
--           failed     the service rejected it (an HTTP 4xx); not delivered
--           uncertain  timeout, network error or 5xx; it MAY have gone out,
--                      so it counts toward the free limit like a sent email
--           skipped    not attempted (see note)
--           not_configured  that service's key or sender isn't set
create table if not exists sent_emails (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  provider text not null check (provider in ('resend', 'brevo', 'none', 'gmail')),
  status text not null check (status in ('sent', 'failed', 'uncertain', 'skipped', 'not_configured')),
  purpose text not null,
  to_email text,
  subject text,
  provider_message_id text,
  contact_message_id uuid references contact_messages(id) on delete set null,
  error text,
  note text
);

create index if not exists sent_emails_provider_created_idx
  on sent_emails (provider, created_at desc);
create index if not exists sent_emails_contact_message_idx
  on sent_emails (contact_message_id);

-- The first version of this table, applied on Nov 28 2026, didn't allow
-- 'gmail'. Widen the check where that version exists.
alter table sent_emails drop constraint if exists sent_emails_provider_check;
alter table sent_emails add constraint sent_emails_provider_check
  check (provider in ('resend', 'brevo', 'none', 'gmail'));
