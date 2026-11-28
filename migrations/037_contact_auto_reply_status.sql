-- Records whether the thank-you auto-reply to a Contact Us submission was
-- sent (via Brevo, functions/_lib/brevo.js), so "did the lead get an email?"
-- can be answered from the database instead of guessed.
--
-- auto_reply_status values:
--   sent            Brevo accepted it (auto_reply_message_id is Brevo's id)
--   failed          Brevo rejected it or was unreachable (see auto_reply_error)
--   not_configured  BREVO_API_KEY / BREVO_SENDER_EMAIL not set in Cloudflare
--   skipped         not attempted (e.g. this address already got one in the last 24h)
--   null            row predates this migration
alter table contact_messages add column if not exists auto_reply_status text;
alter table contact_messages add column if not exists auto_reply_error text;
alter table contact_messages add column if not exists auto_reply_message_id text;
alter table contact_messages add column if not exists auto_reply_at timestamptz;

create index if not exists contact_messages_email_created_idx
  on contact_messages (lower(email), created_at desc);
