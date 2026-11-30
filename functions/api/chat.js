import { neon } from '@neondatabase/serverless';
import { checkRateLimit, clientIp } from '../_lib/rate-limit.js';
import { timingSafeEqualString } from '../_lib/auth.js';

// /api/chat — saved conversations with the website's virtual assistant.
//
// POST (public): chat-assistant.js sends each exchange (what the visitor
//   typed and what the assistant answered) as soon as it happens. Stored:
//   the text, the time and the page path. Never stored: IP address, cookies,
//   account or device details. The IP is only hashed into a short-lived
//   rate-limit key so a script can't fill the table.
// GET (admin token): lists conversations, newest first, or one conversation's
//   messages with ?id=<uuid>. Shown on admin.html under "Website chats".
//
// Records are kept 12 months after a conversation's last message, then
// deleted (see prune()). Change RETENTION below and privacy.html together.

const RETENTION = '12 months';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PAGE_RE = /^\/[A-Za-z0-9._\-\/]{0,120}$/;
const TOPIC_RE = /^[a-z_]{1,24}$/;
const MAX_VISITOR = 300;
const MAX_ASSISTANT = 2000;
const MAX_PER_CONVERSATION = 300;

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

// Drops control characters and masks anything shaped like a card or Social
// Security number, which the chat tells visitors never to type in.
export function cleanText(s, max) {
  if (typeof s !== 'string') return '';
  let t = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g, '').trim();
  t = t.replace(/\b\d(?:[ -]?\d){12,18}\b/g, '[number removed]');
  t = t.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[number removed]');
  return t.slice(0, max);
}

async function hashKey(value) {
  const data = new TextEncoder().encode('gpc-chat:' + value);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest).slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function prune(sql) {
  try {
    await sql`delete from chat_conversations where last_message_at < now() - ${RETENTION}::interval`;
  } catch { /* table missing before migration 039; ignore */ }
}

export async function onRequestPost({ env, request, waitUntil }) {
  // Only the site's own pages may write. Browsers always send Origin on a
  // cross-site POST, so this stops other sites from posting into the table.
  const origin = request.headers.get('Origin');
  if (origin) {
    let ok = false;
    try { ok = new URL(origin).host === new URL(request.url).host; } catch { ok = false; }
    if (!ok) return json({ error: 'forbidden' }, 403);
  }
  const len = Number(request.headers.get('content-length') || 0);
  if (len > 8000) return json({ error: 'too large' }, 413);
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 8000) return json({ error: 'too large' }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'invalid json' }, 400);
  }
  if (!body || typeof body !== 'object') return json({ error: 'invalid body' }, 400);

  const id = typeof body.conversationId === 'string' ? body.conversationId.toLowerCase() : '';
  if (!UUID_RE.test(id)) return json({ error: 'invalid conversation' }, 400);
  const page = typeof body.page === 'string' && PAGE_RE.test(body.page) ? body.page : null;
  const list = Array.isArray(body.messages) ? body.messages.slice(0, 4) : [];
  const messages = [];
  for (const m of list) {
    if (!m || (m.role !== 'visitor' && m.role !== 'assistant')) continue;
    const text = cleanText(m.text, m.role === 'visitor' ? MAX_VISITOR : MAX_ASSISTANT);
    if (!text) continue;
    const topic = typeof m.topic === 'string' && TOPIC_RE.test(m.topic) ? m.topic : null;
    messages.push({ role: m.role, text, topic });
  }
  if (!messages.length) return json({ error: 'no messages' }, 400);

  const sql = neon(env.DATABASE_URL);
  const key = 'chat:' + await hashKey(clientIp(request));
  // A person chatting sends a few messages a minute at most.
  if (!(await checkRateLimit(sql, key, 600, 60))) return json({ error: 'slow down' }, 429);

  const conv = await sql`
    insert into chat_conversations (id, first_page, message_count, last_message_at)
    values (${id}, ${page}, ${messages.length}, now())
    on conflict (id) do update set
      message_count = chat_conversations.message_count + ${messages.length},
      last_message_at = now()
    where chat_conversations.message_count < ${MAX_PER_CONVERSATION}
    returning id
  `;
  if (!conv.length) return json({ error: 'conversation full' }, 429);

  for (const m of messages) {
    await sql`
      insert into chat_messages (conversation_id, role, body, page, topic)
      values (${id}, ${m.role}, ${m.text}, ${page}, ${m.topic})
    `;
  }

  // Cheap housekeeping: about one write in fifty also removes expired chats.
  if (Math.random() < 0.02) {
    const p = prune(sql);
    if (typeof waitUntil === 'function') waitUntil(p); else await p;
  }
  return json({ ok: true }, 201);
}

export async function onRequestGet({ env, request }) {
  const auth = request.headers.get('authorization');
  if (!env.ADMIN_TOKEN || !timingSafeEqualString(auth || '', `Bearer ${env.ADMIN_TOKEN}`)) {
    return json({ error: 'unauthorized' }, 401);
  }
  const sql = neon(env.DATABASE_URL);
  await prune(sql);
  const url = new URL(request.url);
  const id = (url.searchParams.get('id') || '').toLowerCase();

  if (id) {
    if (!UUID_RE.test(id)) return json({ error: 'invalid id' }, 400);
    const messages = await sql`
      select id, created_at, role, body, page, topic
        from chat_messages where conversation_id = ${id}
       order by id asc limit ${MAX_PER_CONVERSATION}
    `;
    return json({ messages });
  }

  const before = url.searchParams.get('before');
  const beforeTs = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;
  const conversations = await sql`
    select c.id, c.started_at, c.last_message_at, c.first_page, c.message_count,
           (select body from chat_messages m
             where m.conversation_id = c.id and m.role = 'visitor'
             order by m.id asc limit 1) as first_question
      from chat_conversations c
     where (${beforeTs}::timestamptz is null or c.last_message_at < ${beforeTs}::timestamptz)
     order by c.last_message_at desc
     limit 50
  `;
  return json({ conversations, retention: RETENTION });
}
