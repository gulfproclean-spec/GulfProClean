import { neon } from '@neondatabase/serverless';
import { sendContactNotificationEmail, sendContactAutoReplyEmail } from '../_lib/email.js';
import { checkRateLimit, clientIp } from '../_lib/rate-limit.js';
import { isHoneypotTripped } from '../_lib/bot-guard.js';

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function onRequestPost({ env, request }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid json' }, 400);
  }
  const { page, name, email, phone, message } = body;

  // Spam bot: pretend it worked, save and send nothing.
  if (isHoneypotTripped(body)) return json({ ok: true }, 201);

  const requiredStrings = { name, email, message };
  const missing = Object.entries(requiredStrings).filter(([, v]) => typeof v !== 'string' || !v.trim());
  if (missing.length > 0) {
    return json({ error: 'Please fill in your name, email, and message.' }, 400);
  }
  // Size caps so the form can't be used to store or email huge payloads.
  const tooLong = (v, max) => typeof v === 'string' && v.trim().length > max;
  if (tooLong(name, 100) || tooLong(email, 254) || tooLong(phone, 40) || tooLong(page, 200)) {
    return json({ error: 'One of the fields is too long.' }, 400);
  }
  if (tooLong(message, 5000)) {
    return json({ error: 'Please keep your message under 5,000 characters.' }, 400);
  }
  if (!EMAIL_RE.test(email.trim())) {
    return json({ error: 'Please enter a valid email address.' }, 400);
  }

  const sql = neon(env.DATABASE_URL);

  // This form has no login gate (unlike applications/vendor pricing, which
  // require an account) — anyone can hit it with a script, and every
  // submission sends an email. Cap it at a generous rate for a real visitor
  // filling out a form by hand, but tight enough to blunt a spam/flood
  // script. See functions/_lib/rate-limit.js.
  const allowed = await checkRateLimit(sql, `contact:${clientIp(request)}`, 600, 5);
  if (!allowed) {
    return json({ error: 'Too many messages sent. Please try again in a few minutes.' }, 429);
  }

  const rows = await sql`
    insert into contact_messages (page, name, email, phone, message)
    values (${typeof page === 'string' && page.trim() ? page.trim() : null}, ${name.trim()}, ${email.trim()}, ${typeof phone === 'string' && phone.trim() ? phone.trim() : null}, ${message.trim()})
    returning id, created_at
  `;

  const id = rows[0].id;
  const cleanEmail = email.trim();
  const cleanName = name.trim();

  // At most one thank-you per address per 24 hours, so a script can't use
  // the form to flood someone else's inbox from our sender. Only a reply
  // that actually went out counts, so a failed one is retried next time.
  let alreadyReplied = false;
  try {
    const recent = await sql`
      select 1 from contact_messages
      where lower(email) = lower(${cleanEmail})
        and id <> ${id}
        and auto_reply_status = 'sent'
        and created_at > now() - interval '24 hours'
      limit 1
    `;
    alreadyReplied = recent.length > 0;
  } catch {
    // Fails before migrations/037 adds auto_reply_status. Fall through and
    // send; the IP rate limit above still applies.
  }

  const autoReply = alreadyReplied
    ? Promise.resolve({ status: 'skipped', error: 'already sent to this address in the last 24 hours' })
    : sendContactAutoReplyEmail(env, { name: cleanName, email: cleanEmail }, { sql, contactMessageId: id });

  const [, replyOutcome] = await Promise.allSettled([
    sendContactNotificationEmail(env, {
      name: cleanName, email: cleanEmail,
      phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
      message: message.trim(),
      page: typeof page === 'string' ? page.trim() : null,
    }),
    autoReply,
  ]);

  const result = replyOutcome.status === 'fulfilled' && replyOutcome.value
    ? replyOutcome.value
    : { status: 'failed', error: 'unexpected error' };

  // Record the outcome on the row. Best-effort: before
  // migrations/037_contact_auto_reply_status.sql is run these columns don't
  // exist, and the submission must still succeed.
  try {
    await sql`
      update contact_messages set
        auto_reply_status = ${result.status},
        auto_reply_error = ${result.error || null},
        auto_reply_message_id = ${result.messageId || null},
        auto_reply_at = now()
      where id = ${id}
    `;
  } catch {
    // ignore - see above
  }

  return json({ ok: true, id }, 201);
}
