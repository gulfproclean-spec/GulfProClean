// -- Resend transactional email transport -------------------------------
// The first choice for mail that goes OUT to someone outside the business
// (today: the thank-you auto-reply to a Contact Us submission). Brevo
// (functions/_lib/brevo.js) is the backup; see sendOutboundEmail() below.
//
// Configuration (Cloudflare Pages → Settings → Variables and Secrets):
//   RESEND_API_KEY       — a Resend API key with "Sending access"
//                          (resend.com → API Keys). Add it as an encrypted
//                          Secret, never in this repo.
//   RESEND_SENDER_EMAIL  — optional From address. Falls back to
//                          BREVO_SENDER_EMAIL. Its domain (gulfproclean.com)
//                          must be verified in Resend → Domains, or Resend
//                          rejects the send with HTTP 403.
//   RESEND_SENDER_NAME   — optional display name; falls back to
//                          BREVO_SENDER_NAME, then "Gulf ProClean".
//
// The legacy FROM_EMAIL variable is deliberately NOT read: it dates from the
// August setup and may still hold Resend's shared test sender, which only
// delivers to the Resend account owner's own inbox.
//
// Never throws. Returns { status, messageId?, error?, httpStatus? }. Logs carry
// only the HTTP status and Resend's error name, never the recipient or body.

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const TIMEOUT_MS = 8000;

function clip(s, n) {
  return typeof s === 'string' ? s.slice(0, n) : '';
}

// Strip anything that could break out of the "Name <address>" header form.
function safeDisplayName(s) {
  return clip(String(s || ''), 70).replace(/[\r\n<>"]/g, '').trim();
}

export function resendSenderEmail(env) {
  return env.RESEND_SENDER_EMAIL || env.BREVO_SENDER_EMAIL || '';
}

export async function sendResendEmail(env, { to, subject, html, text, replyTo }) {
  const fromEmail = resendSenderEmail(env);
  if (!env.RESEND_API_KEY || !fromEmail) {
    return { status: 'not_configured' };
  }
  if (!to) return { status: 'skipped', error: 'no recipient' };

  const name = safeDisplayName(env.RESEND_SENDER_NAME || env.BREVO_SENDER_NAME || 'Gulf ProClean');
  const payload = {
    from: name ? `${name} <${fromEmail}>` : fromEmail,
    to: [to],
    subject,
    html,
  };
  if (text) payload.text = text;
  if (replyTo) payload.reply_to = replyTo;

  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let data = null;
    try { data = await res.json(); } catch { /* empty or non-JSON body */ }
    if (res.ok) {
      return { status: 'sent', messageId: clip(data && data.id, 200) || null };
    }
    const code = clip(data && data.name, 60) || 'error';
    const message = clip(data && data.message, 300);
    console.error(`resend send failed: HTTP ${res.status} ${code}`);
    return {
      status: 'failed',
      httpStatus: res.status,
      error: `HTTP ${res.status} ${code}${message ? ': ' + message : ''}`,
    };
  } catch (e) {
    const reason = e && e.name === 'TimeoutError' ? 'timeout' : 'network error';
    console.error(`resend send failed: ${reason}`);
    return { status: 'failed', error: reason };
  }
}
