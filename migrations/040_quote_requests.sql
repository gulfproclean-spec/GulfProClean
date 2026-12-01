-- Quote requests from the "Get My Free Quote" form on the quote pages
-- (AuthGate in gulfproclean-shared.jsx -> functions/api/quote-requests.js).
--
-- A visitor gives their name, phone, email, property address and the
-- service they want, then sees their exact price right away. No password
-- and no account: an account is only made later, when they go ahead and
-- book (book.html). Only the admin page (admin token) can read these.
--
-- Run once in the Neon console's SQL Editor, like the other migrations.
create table if not exists quote_requests (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  side text not null check (side in ('residential', 'commercial')),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  phone text not null check (char_length(phone) between 7 and 40),
  address text not null check (char_length(address) between 3 and 300),
  service text not null check (char_length(service) between 1 and 80),
  page text
);

create index if not exists quote_requests_created_idx on quote_requests (created_at desc);
