// -- Brevo transactional email transport --------------------------------
// Used for mail that goes OUT to someone outside the business (today: the
// thank-you auto-reply to a Contact Us submission). Internal notifications
// still go through the Gmail API transport in functions/_lib/email.js.
//
// Configuration (Cloudflare Pages → Settings → Environment variables):
//   BREVO_API_KEY       — a Brevo API v3 key (Brevo → SMTP & API → API keys).
//                         Add it as an encrypted "Secret", never in this repo.
//   BREVO_SENDER_EMAIL  — the From address. It must be a sender that is
//                         verified in Brevo (Brevo → Senders, Domains &
//                         Dedicated IPs), or Brevo rejects every send.
//   BREVO_SENDER_NAME   — optional display name (default "Gulf ProClean").
//
// Like the Gmail transport, this never throws: it returns a small result
// object so the caller can record what happened, and it is a no-op
// (status "not_configured") until BREVO_API_KEY and BREVO_SENDER_EMAIL are
// both set. Logs carry only the HTTP status and Brevo's error code, never
// the recipient or the message body.

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 8000;

function clip(s, n) {
  return typeof s === 'string' ? s.slice(0, n) : '';
}

export async function sendBrevoEmail(env, { to, toName, subject, html, text, replyTo }) {
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
    return { status: 'not_configured' };
  }
  if (!to) return { status: 'skipped', error: 'no recipient' };

  const payload = {
    sender: { email: env.BREVO_SENDER_EMAIL, name: env.BREVO_SENDER_NAME || 'Gulf ProClean' },
    to: [toName ? { email: to, name: clip(toName, 70) } : { email: to }],
    subject,
    htmlContent: html,
  };
  if (text) payload.textContent = text;
  if (replyTo) payload.replyTo = { email: replyTo };

  try {
    const res = await fetch(BREVO_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let data = null;
    try { data = await res.json(); } catch { /* empty or non-JSON body */ }
    if (res.ok) {
      return { status: 'sent', messageId: clip(data && data.messageId, 200) || null };
    }
    const code = clip(data && data.code, 60) || 'error';
    const message = clip(data && data.message, 300);
    console.error(`brevo send failed: HTTP ${res.status} ${code}`);
    return {
      status: 'failed',
      httpStatus: res.status,
      error: `HTTP ${res.status} ${code}${message ? ': ' + message : ''}`,
    };
  } catch (e) {
    const reason = e && e.name === 'TimeoutError' ? 'timeout' : 'network error';
    console.error(`brevo send failed: ${reason}`);
    return { status: 'failed', error: reason };
  }
}
