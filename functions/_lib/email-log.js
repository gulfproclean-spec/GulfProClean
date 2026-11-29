// -- Sent email log and free-plan limits ---------------------------------
// Every attempt to email someone outside the business through Resend or
// Brevo (and the upgrade alert below, through Gmail) is written to the sent_emails table (migrations/038_sent_emails.sql),
// with which service was used. The same table is counted before each send to
// keep BOTH services on their free plans:
//
//   Resend free: 3,000 emails a month and 100 a day (Resend → Settings → Usage)
//   Brevo free:  300 emails a day                 (Brevo → My plan)
//
// The caps below stop a little short of those limits, because emails sent
// from outside this site (a test from the Resend dashboard, a Brevo
// campaign) use the same allowance but never reach this table. The counts
// use rolling windows (the last 24 hours, the last 31 days), which are never
// smaller than the providers' own day or month, so the site can't go over.
// "uncertain" attempts (timeout, network error, 5xx) count too, since they
// may have gone out.
//
// If counting fails (for example before migration 038 is run), sending goes
// ahead as before: both accounts are on free plans with no pay-as-you-go,
// so a provider at its limit refuses the email rather than charging for it.

export const FREE_LIMIT_CAPS = Object.freeze({
  resendDaily: 95,      // Resend free limit: 100 a day
  resendMonthly: 2950,  // Resend free limit: 3,000 a month
  brevoDaily: 290,      // Brevo free limit: 300 a day
});

// After upgrading a plan, raise its cap without a code change by setting
// RESEND_DAILY_CAP, RESEND_MONTHLY_CAP or BREVO_DAILY_CAP (a whole number)
// in Cloudflare Pages. Anything missing or invalid uses the free default.
export function freeLimitCaps(env = {}) {
  const pick = (v, d) => {
    const x = Number(v);
    return Number.isInteger(x) && x >= 0 ? x : d;
  };
  return {
    resendDaily: pick(env.RESEND_DAILY_CAP, FREE_LIMIT_CAPS.resendDaily),
    resendMonthly: pick(env.RESEND_MONTHLY_CAP, FREE_LIMIT_CAPS.resendMonthly),
    brevoDaily: pick(env.BREVO_DAILY_CAP, FREE_LIMIT_CAPS.brevoDaily),
  };
}

const COUNTED = ['sent', 'uncertain'];

// Returns { resendDay, resendMonth, brevoDay } or null if the table can't be read.
export async function providerUsage(sql) {
  if (!sql) return null;
  try {
    const rows = await sql`
      select
        count(*) filter (where provider = 'resend' and created_at > now() - interval '24 hours') as resend_day,
        count(*) filter (where provider = 'resend') as resend_month,
        count(*) filter (where provider = 'brevo' and created_at > now() - interval '24 hours') as brevo_day
      from sent_emails
      where status = any(${COUNTED})
        and created_at > now() - interval '31 days'
    `;
    const r = rows[0] || {};
    return {
      resendDay: Number(r.resend_day) || 0,
      resendMonth: Number(r.resend_month) || 0,
      brevoDay: Number(r.brevo_day) || 0,
    };
  } catch (e) {
    console.error('sent_emails usage check failed');
    return null;
  }
}

export function resendWithinFreeLimit(usage, env) {
  const caps = freeLimitCaps(env);
  return !usage || (usage.resendDay < caps.resendDaily && usage.resendMonth < caps.resendMonthly);
}

export function brevoWithinFreeLimit(usage, env) {
  return !usage || usage.brevoDay < freeLimitCaps(env).brevoDaily;
}

// True once about 80% of the free emails are used, so the owner gets an
// early "upgrade soon" email (functions/_lib/email.js sendFreeLimitAlert):
//   - Resend has used 80% of its monthly cap (the slow, growing limit), or
//   - in the last 24 hours, Resend and Brevo together have used 80% of
//     their combined daily caps (both close to running out today).
export const WARNING_SHARE = 0.8;
export function freeLimitWarning(usage, env) {
  if (!usage) return false;
  const caps = freeLimitCaps(env);
  const monthly = caps.resendMonthly > 0 && usage.resendMonth >= WARNING_SHARE * caps.resendMonthly;
  const dailyRoom = caps.resendDaily + caps.brevoDaily;
  const daily = dailyRoom > 0 && (usage.resendDay + usage.brevoDay) >= WARNING_SHARE * dailyRoom;
  return monthly || daily;
}

function clip(s, n) {
  return typeof s === 'string' && s ? s.slice(0, n) : null;
}

// Best-effort: a logging failure never blocks or fails a send.
export async function logSentEmail(sql, row) {
  if (!sql) return;
  try {
    await sql`
      insert into sent_emails
        (provider, status, purpose, to_email, subject, provider_message_id, contact_message_id, error, note)
      values (
        ${row.provider}, ${row.status}, ${clip(row.purpose, 60) || 'other'},
        ${clip(row.to, 320)}, ${clip(row.subject, 300)}, ${clip(row.providerMessageId, 200)},
        ${row.contactMessageId || null}, ${clip(row.error, 500)}, ${clip(row.note, 300)}
      )
    `;
  } catch (e) {
    console.error('sent_emails insert failed');
  }
}
