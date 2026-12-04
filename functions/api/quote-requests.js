// Quote requests ("Get My Free Quote" on residential-quote.html and
// commercial-quote.html). See migrations/040_quote_requests.sql.
//
// POST (public, no login): saves the visitor's name, phone, email, property
// address and service, and emails the business a heads-up. The visitor then
// sees their price on the page; nothing here creates an account or a
// session, so typing someone else's email can never sign anyone in.
// GET (admin token only): the newest requests for admin.html.
import { neon } from '@neondatabase/serverless';
import { sendQuoteRequestNotificationEmail } from '../_lib/email.js';
import { checkRateLimit, clientIp } from '../_lib/rate-limit.js';
import { timingSafeEqualString } from '../_lib/auth.js';
import { validateQuoteRequest } from '../_lib/quote-request.js';
import { isHoneypotTripped } from '../_lib/bot-guard.js';

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}

export async function onRequestPost({ env, request, waitUntil }) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'invalid json' }, 400); }
  // Spam bot: pretend it worked, save and send nothing.
  if (isHoneypotTripped(body)) return json({ ok: true }, 201);
  const checked = validateQuoteRequest(body);
  if (checked.error) return json({ error: checked.error }, 400);
  const q = checked.value;

  const sql = neon(env.DATABASE_URL);
  // No login on this form, so cap it per IP like the contact form.
  const allowed = await checkRateLimit(sql, `quote:${clientIp(request)}`, 600, 5);
  if (!allowed) return json({ error: 'Too many requests. Please try again in a few minutes.' }, 429);

  const rows = await sql`
    insert into quote_requests (side, name, email, phone, address, service, page)
    values (${q.side}, ${q.name}, ${q.email}, ${q.phone}, ${q.address}, ${q.service}, ${q.page})
    returning id, created_at
  `;

  // The heads-up email is best-effort: the visitor still gets their price.
  const note = sendQuoteRequestNotificationEmail(env, q).catch(() => {});
  if (typeof waitUntil === 'function') waitUntil(note); else await note;

  return json({ ok: true, id: rows[0].id, name: q.name, email: q.email, side: q.side }, 201);
}

export async function onRequestGet({ env, request }) {
  const auth = request.headers.get('authorization');
  if (!env.ADMIN_TOKEN || !timingSafeEqualString(auth || '', `Bearer ${env.ADMIN_TOKEN}`)) {
    return json({ error: 'unauthorized' }, 401);
  }
  const sql = neon(env.DATABASE_URL);
  const url = new URL(request.url);
  const before = url.searchParams.get('before');
  const beforeTs = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;
  const requests = await sql`
    select id, created_at, side, name, email, phone, address, service, page
      from quote_requests
     where (${beforeTs}::timestamptz is null or created_at < ${beforeTs}::timestamptz)
     order by created_at desc
     limit 50
  `;
  return json({ requests });
}
