-- Website chat records (chat-assistant.js -> functions/api/chat.js).
--
-- Every conversation with the site's virtual assistant is saved so the
-- business can read what visitors ask and improve the answers. Stored: the
-- messages, when they were sent and the page they were sent from. NOT
-- stored: IP address, account, cookies or any device details. The chat
-- tells visitors their chats are saved and links to privacy.html#chat.
--
-- Retention: 12 months after a conversation's last message, then deleted
-- (functions/api/chat.js prunes on writes and whenever an admin opens the
-- list). Deleting a conversation deletes its messages.
--
-- Run once in the Neon console's SQL Editor, like the other migrations.
create table if not exists chat_conversations (
  id uuid primary key,
  started_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  first_page text,
  message_count int not null default 0
);

create table if not exists chat_messages (
  id bigserial primary key,
  conversation_id uuid not null references chat_conversations(id) on delete cascade,
  created_at timestamptz not null default now(),
  role text not null check (role in ('visitor', 'assistant')),
  body text not null check (char_length(body) between 1 and 2000),
  page text,
  topic text
);

create index if not exists chat_messages_conversation_idx on chat_messages (conversation_id, id);
create index if not exists chat_conversations_last_message_idx on chat_conversations (last_message_at desc);
