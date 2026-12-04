import { sendBrevoEmail } from './brevo.js';
import { sendResendEmail } from './resend.js';
import {
  providerUsage, resendWithinFreeLimit, brevoWithinFreeLimit, freeLimitCaps, freeLimitWarning, logSentEmail,
} from './email-log.js';

const GMAIL_ADDRESS = 'gulfproclean@gmail.com';
const CONTACT_INBOX = GMAIL_ADDRESS;

// The neon serverless driver normally returns a `date` column as a plain
// 'YYYY-MM-DD' string, but callers of this module (e.g. functions/_lib/
// payments.js passing booking.scheduled_date straight through) don't all
// guarantee that, so every date-formatting helper below accepts either.
function toDateStr(d) {
  return typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10);
}

function formatDate(dateStr) {
  if (!dateStr) return null;
  const [y, m, d] = toDateStr(dateStr).split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

function billingLabelFor(bookingType, months) {
  if (bookingType !== 'Monthly') return bookingType;
  if (months < 1) return 'Biweekly';
  if (months > 1) return `Monthly × ${months} mo`;
  return 'Monthly';
}

// -- .ics calendar attachment ---------------------------------------------
// Floating local time (no Z suffix, no TZID) — matches how scheduled_date/
// scheduled_time are treated everywhere else in this app (naive values,
// never converted through an explicit timezone). Calendar apps display a
// floating time as-is, which is correct here since the customer's own
// calendar app runs in the same timezone as the service address.

function icsPad(n) { return String(n).padStart(2, '0'); }

function icsDateTime(dateStr, timeStr) {
  return `${toDateStr(dateStr).replace(/-/g, '')}T${timeStr.replace(':', '')}00`;
}

function addHours(dateStr, timeStr, hours) {
  const [y, m, d] = toDateStr(dateStr).split('-').map(Number);
  const [h, mi] = timeStr.split(':').map(Number);
  const dt = new Date(y, m - 1, d, h, mi);
  dt.setHours(dt.getHours() + hours);
  return {
    date: `${dt.getFullYear()}-${icsPad(dt.getMonth() + 1)}-${icsPad(dt.getDate())}`,
    time: `${icsPad(dt.getHours())}:${icsPad(dt.getMinutes())}`,
  };
}

function escapeIcsText(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

// Same UID across a booking's confirmation and any later reschedule emails,
// so calendar apps that support it treat the follow-up .ics as an update to
// the same event rather than a duplicate.
function buildBookingIcs({ bookingId, summary, description, location, scheduledDate, scheduledTime, durationHours = 4 }) {
  const dtStart = icsDateTime(scheduledDate, scheduledTime);
  const end = addHours(scheduledDate, scheduledTime, durationHours);
  const dtEnd = icsDateTime(end.date, end.time);
  const now = new Date();
  const dtStamp = `${now.getUTCFullYear()}${icsPad(now.getUTCMonth() + 1)}${icsPad(now.getUTCDate())}T${icsPad(now.getUTCHours())}${icsPad(now.getUTCMinutes())}${icsPad(now.getUTCSeconds())}Z`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gulf ProClean//Booking//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:booking-${bookingId}@gulfproclean.com`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(location)}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

function money(n) {
  const cents = Math.round(n * 100);
  const dollars = cents / 100;
  return '$' + (cents % 100 === 0
    ? dollars.toLocaleString('en-US')
    : dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
}

// -- HTML escaping ---------------------------------------------------------
// Every value interpolated into an email's HTML that originates from a
// customer, applicant or vendor (name, address, phone, notes, message
// bodies, etc.) is passed through this first. Without it, a value containing
// markup would render as markup in whatever mail client opens the
// notification — declared once here and used by every template below,
// including the plain `<div>` templates (booking confirmation/notification,
// contact form) that used to interpolate customer text directly.
function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// -- Gmail API transport ----------------------------------------------
// All outbound mail is sent through the Gmail API as gulfproclean@gmail.com,
// authenticated via a long-lived OAuth2 refresh token (see README.md's
// "Email" section for the one-time Google Cloud setup). Every function
// below is best-effort: it never throws, and is a silent no-op until
// GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET / GMAIL_REFRESH_TOKEN are all set,
// so the site still works end-to-end before email is configured.

async function getGmailAccessToken(env) {
  if (!env.GMAIL_CLIENT_ID || !env.GMAIL_CLIENT_SECRET || !env.GMAIL_REFRESH_TOKEN) return null;
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.GMAIL_CLIENT_ID,
        client_secret: env.GMAIL_CLIENT_SECRET,
        refresh_token: env.GMAIL_REFRESH_TOKEN,
        grant_type: 'refresh_token',
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.access_token || null;
  } catch (e) {
    return null;
  }
}

// UTF-8 safe base64 helpers (Workers has no Buffer; btoa only handles
// Latin1, so the string is first turned into UTF-8 bytes).
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function utf8ToBase64Url(str) {
  return utf8ToBase64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// attachment: { filename, mimeType, content } — content is a plain string,
// base64-encoded here (RFC 2045 76-char line wrapping).
function buildRawMessage({ to, subject, html, replyTo, attachment }) {
  const headers = [
    `From: Gulf ProClean <${GMAIL_ADDRESS}>`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${utf8ToBase64(subject)}?=`,
    'MIME-Version: 1.0',
  ];
  if (replyTo) headers.push(`Reply-To: ${replyTo}`);

  if (!attachment) {
    headers.push('Content-Type: text/html; charset="UTF-8"');
    return utf8ToBase64Url(headers.join('\r\n') + '\r\n\r\n' + html);
  }

  const boundary = `gpc_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
  const attachmentB64 = utf8ToBase64(attachment.content).replace(/(.{76})/g, '$1\r\n');
  const body = [
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    '',
    html,
    `--${boundary}`,
    `Content-Type: ${attachment.mimeType}; name="${attachment.filename}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${attachment.filename}"`,
    '',
    attachmentB64,
    `--${boundary}--`,
  ].join('\r\n');
  return utf8ToBase64Url(headers.join('\r\n') + '\r\n\r\n' + body);
}

// Returns 'sent', 'failed' or 'not_configured'. Existing callers ignore it.
async function sendGmail(env, { to, subject, html, replyTo, attachment }) {
  if (!to) return 'failed';
  const accessToken = await getGmailAccessToken(env);
  if (!accessToken) return 'not_configured';
  try {
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: buildRawMessage({ to, subject, html, replyTo, attachment }) }),
    });
    return res.ok ? 'sent' : 'failed';
  } catch (e) {
    // Email is best-effort - never block or fail the caller.
    return 'failed';
  }
}

// -- Messages ------------------------------------------------------------

export async function sendBookingConfirmationEmail(env, {
  to, bookingId, page, tier, address, scheduledDate, scheduledTime, finalTotal, bookingType, months, technicianName,
}) {
  const dateStr = formatDate(scheduledDate);
  const pageLabel = page === 'residential' ? 'Residential' : 'Commercial';
  const billingLabel = billingLabelFor(bookingType, months);

  const refundNote = bookingType === 'One-time'
    ? "This is a one-time visit. If it hasn't happened yet, you can cancel anytime for a full refund minus a $50 cancellation fee."
    : (months >= 6
        ? `You're on our ${months}-month subscription (${months >= 12 ? 52 : 26} weeks). You can cancel anytime — the discount already applied is deducted from your refund.`
        : "You're on our month-to-month plan. Cancel anytime — no notice period required.");

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#153238">
      <h2 style="margin:0 0 8px">Booking confirmed</h2>
      <p style="color:#3d4a4d">Thanks for booking with Gulf ProClean. Here are your details:</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
        <tr><td style="padding:6px 0;color:#7a746a">Service</td><td style="padding:6px 0;text-align:right">${esc(tier)} (${pageLabel})</td></tr>
        <tr><td style="padding:6px 0;color:#7a746a">Address</td><td style="padding:6px 0;text-align:right">${esc(address)}</td></tr>
        <tr><td style="padding:6px 0;color:#7a746a">Billing</td><td style="padding:6px 0;text-align:right">${billingLabel}</td></tr>
        ${dateStr ? `<tr><td style="padding:6px 0;color:#7a746a">Scheduled</td><td style="padding:6px 0;text-align:right">${dateStr} at ${esc(scheduledTime)}</td></tr>` : ''}
        ${technicianName ? `<tr><td style="padding:6px 0;color:#7a746a">Technician</td><td style="padding:6px 0;text-align:right">${esc(technicianName)}</td></tr>` : ''}
        <tr><td style="padding:12px 0;font-weight:600;border-top:1px solid #e3ded2">Total paid</td><td style="padding:12px 0;font-weight:600;text-align:right;border-top:1px solid #e3ded2">${money(finalTotal)}</td></tr>
      </table>
      <p style="font-size:13px;color:#7a746a">${refundNote}</p>
      ${technicianName ? `<p style="font-size:13px;color:#7a746a">${esc(technicianName)} is assigned to this visit; the office may reassign it if needed.</p>` : ''}
      <p style="font-size:13px;color:#7a746a">Manage or reschedule this booking anytime from your account.</p>
      ${scheduledDate && scheduledTime ? '<p style="font-size:13px;color:#7a746a">A calendar invite for your first visit is attached.</p>' : ''}
    </div>
  `;

  const attachment = (bookingId && scheduledDate && scheduledTime) ? {
    filename: 'gulf-proclean-visit.ics',
    mimeType: 'text/calendar; method=PUBLISH',
    content: buildBookingIcs({
      bookingId,
      summary: `Gulf ProClean — ${tier} ${pageLabel} Cleaning`,
      description: `${tier} ${pageLabel} cleaning visit. Billing: ${billingLabel}.${technicianName ? ` Technician: ${technicianName}.` : ''}`,
      location: address,
      scheduledDate, scheduledTime,
    }),
  } : undefined;

  await sendGmail(env, { to, subject: 'Your Gulf ProClean booking is confirmed', html, attachment });
}

// Sent by functions/api/cron/renewal-reminders.js at ~30 days, ~15 days,
// and on the day a 6- or 12-month subscription's commitment period ends.
export async function sendRenewalReminderEmail(env, { to, page, tier, months, endDate, daysUntilEnd }) {
  const dateStr = formatDate(endDate);
  const pageLabel = page === 'residential' ? 'Residential' : 'Commercial';
  const when = daysUntilEnd <= 0 ? 'today' : `in ${daysUntilEnd} day${daysUntilEnd === 1 ? '' : 's'}`;

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#153238">
      <h2 style="margin:0 0 8px">Your subscription is ending ${when}</h2>
      <p style="color:#3d4a4d">Your ${months}-month ${esc(tier)} plan (${pageLabel}) ends on ${dateStr}. Renew from your account to keep your discounted rate and stay on schedule.</p>
      <p style="font-size:13px;color:#7a746a">Manage or renew this subscription anytime from your account.</p>
    </div>
  `;

  await sendGmail(env, { to, subject: `Your Gulf ProClean subscription ends ${when}`, html });
}

// Best-effort: notifies the business inbox whenever a booking is marked
// paid, with everything the customer submitted plus the final price — the
// company-facing counterpart to sendBookingConfirmationEmail, which only
// goes to the customer. Almost every field here is customer-supplied
// (name, email, phone, address, billing name/address, notes) and is escaped
// before interpolation.
export async function sendBookingNotificationEmail(env, {
  page, tier, address, billingName, billingAddress, scheduledDate, scheduledTime, finalTotal, grossTotal,
  bookingType, months, frequency, visitsCount, firstName, lastName, phone, customerEmail, notes, technicianName,
}) {
  const dateStr = formatDate(scheduledDate);
  const pageLabel = page === 'residential' ? 'Residential' : 'Commercial';
  const billingLabel = billingLabelFor(bookingType, months);
  const fullName = [firstName, lastName].filter(Boolean).join(' ');

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#153238">
      <h2 style="margin:0 0 8px">New paid booking</h2>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
        <tr><td style="padding:6px 0;color:#7a746a">Customer</td><td style="padding:6px 0;text-align:right">${esc(fullName)}</td></tr>
        <tr><td style="padding:6px 0;color:#7a746a">Email</td><td style="padding:6px 0;text-align:right">${esc(customerEmail || '')}</td></tr>
        ${phone ? `<tr><td style="padding:6px 0;color:#7a746a">Phone</td><td style="padding:6px 0;text-align:right">${esc(phone)}</td></tr>` : ''}
        <tr><td style="padding:6px 0;color:#7a746a">Service</td><td style="padding:6px 0;text-align:right">${esc(tier)} (${pageLabel})</td></tr>
        <tr><td style="padding:6px 0;color:#7a746a">Address</td><td style="padding:6px 0;text-align:right">${esc(address)}</td></tr>
        ${billingName ? `<tr><td style="padding:6px 0;color:#7a746a">Billing name</td><td style="padding:6px 0;text-align:right">${esc(billingName)}</td></tr>` : ''}
        ${billingAddress ? `<tr><td style="padding:6px 0;color:#7a746a">Billing address</td><td style="padding:6px 0;text-align:right">${esc(billingAddress)}</td></tr>` : ''}
        <tr><td style="padding:6px 0;color:#7a746a">Billing</td><td style="padding:6px 0;text-align:right">${billingLabel}</td></tr>
        <tr><td style="padding:6px 0;color:#7a746a">Frequency</td><td style="padding:6px 0;text-align:right">${esc(frequency || '—')}</td></tr>
        ${visitsCount ? `<tr><td style="padding:6px 0;color:#7a746a">Visits</td><td style="padding:6px 0;text-align:right">${visitsCount}</td></tr>` : ''}
        ${dateStr ? `<tr><td style="padding:6px 0;color:#7a746a">Scheduled</td><td style="padding:6px 0;text-align:right">${dateStr} at ${esc(scheduledTime)}</td></tr>` : ''}
        ${technicianName ? `<tr><td style="padding:6px 0;color:#7a746a">Assigned technician</td><td style="padding:6px 0;text-align:right">${esc(technicianName)}</td></tr>` : ''}
        ${notes ? `<tr><td style="padding:6px 0;color:#7a746a">Notes</td><td style="padding:6px 0;text-align:right">${esc(notes)}</td></tr>` : ''}
        <tr><td style="padding:12px 0;font-weight:600;border-top:1px solid #e3ded2">Total paid</td><td style="padding:12px 0;font-weight:600;text-align:right;border-top:1px solid #e3ded2">${money(finalTotal)}</td></tr>
      </table>
    </div>
  `;

  await sendGmail(env, {
    to: CONTACT_INBOX,
    subject: `New paid booking: ${fullName || 'customer'} (${pageLabel})`,
    html,
    replyTo: customerEmail || undefined,
  });
}

// Notifies the business inbox when a customer submits the Contact Us form.
// The message itself is always stored in contact_messages regardless of
// whether this email succeeds or Gmail is even configured. name, email,
// phone, page and message all come straight from the public form, so every
// one of them is escaped before interpolation.
export async function sendContactNotificationEmail(env, { name, email, phone, message, page }) {
  const pageLabel = page ? esc(page.charAt(0).toUpperCase() + page.slice(1)) : 'General';

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#153238">
      <h2 style="margin:0 0 8px">New contact form submission</h2>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
        <tr><td style="padding:6px 0;color:#7a746a">From</td><td style="padding:6px 0;text-align:right">${esc(name)}</td></tr>
        <tr><td style="padding:6px 0;color:#7a746a">Email</td><td style="padding:6px 0;text-align:right">${esc(email)}</td></tr>
        ${phone ? `<tr><td style="padding:6px 0;color:#7a746a">Phone</td><td style="padding:6px 0;text-align:right">${esc(phone)}</td></tr>` : ''}
        <tr><td style="padding:6px 0;color:#7a746a">Page</td><td style="padding:6px 0;text-align:right">${pageLabel}</td></tr>
      </table>
      <p style="color:#3d4a4d;white-space:pre-wrap">${esc(message)}</p>
    </div>
  `;

  await sendGmail(env, {
    to: CONTACT_INBOX,
    subject: `New contact message from ${name}`,
    html,
    replyTo: email,
  });
}

// New phone lead from the AI phone assistant (functions/api/voice/lead.js),
// sent to the business inbox only when VOICE_LEAD_DESTINATIONS includes
// "email". rows are [label, value] pairs from voice-lead.js summaryLines();
// every value came from a speech transcript, so all of it is escaped.
// Returns 'sent', 'failed' or 'not_configured'.
export async function sendPhoneLeadNotificationEmail(env, { name, rows, applicant = false }) {
  const body = (rows || []).map(([k, v]) =>
    `<tr><td style="padding:6px 0;color:#7a746a;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;text-align:right">${esc(v)}</td></tr>`
  ).join('');
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#153238">
      <h2 style="margin:0 0 8px">${applicant ? 'New job applicant by phone' : 'New phone lead'}</h2>
      <p style="color:#3d4a4d;margin:0">${applicant
        ? 'Taken by the AI phone assistant. They called about working for Gulf ProClean. Reach out if there\'s a fit.'
        : 'Taken by the AI phone assistant. Call them back at a time they gave (see Notes), or by the next business day.'}</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">${body}</table>
    </div>
  `;
  const who = String(name || '').replace(/[\r\n]+/g, ' ').slice(0, 80) || 'a caller';
  return sendGmail(env, { to: CONTACT_INBOX, subject: applicant ? `New job applicant by phone: ${who}` : `New phone lead from ${who}`, html });
}

// Heads-up to the business when someone asks for a quote on the quote
// pages (functions/api/quote-requests.js). Every field is visitor-typed:
// escaped in the body, and the subject carries no visitor text.
export async function sendQuoteRequestNotificationEmail(env, { side, name, email, phone, address, service, page }) {
  const row = (k, v) => `<tr><td style="padding:6px 0;color:#7a746a">${k}</td><td style="padding:6px 0;text-align:right">${esc(v)}</td></tr>`;
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#153238">
      <h2 style="margin:0 0 8px">New quote request (${side === 'commercial' ? 'business' : 'home'})</h2>
      <p style="color:#3d4a4d;margin:0 0 8px">They saw their price on the website. It's also listed in the admin page under Quote requests.</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
        ${row('Name', name)}${row('Email', email)}${row('Phone', phone)}${row('Address', address)}${row('Service', service)}${page ? row('Page', page) : ''}
      </table>
    </div>
  `;
  await sendGmail(env, {
    to: CONTACT_INBOX,
    subject: side === 'commercial' ? 'New business quote request' : 'New home quote request',
    html,
    replyTo: email,
  });
}

// Thank-you auto-reply to the person who filled in the Contact Us form,
// sent through Resend, with Brevo as the backup (sendOutboundEmail below),
// rather than Gmail. Returns { status, messageId?, error? } so the caller
// can record it on the contact_messages row.
//
// The form has no login, so anyone can type any address into it. To keep
// this from being usable as a relay for spam or harassment, the reply never
// echoes the submitted message, and only a short, escaped first name from
// the form appears in it.
export async function sendContactAutoReplyEmail(env, { name, email }, log = {}) {
  const firstName = String(name || '').trim().split(/\s+/)[0].slice(0, 40);
  const greeting = firstName ? `Hi ${esc(firstName)},` : 'Hi,';
  const textGreeting = firstName ? `Hi ${firstName},` : 'Hi,';

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#153238;line-height:1.5">
      <p>${greeting}</p>
      <p>Thanks for reaching out to Gulf ProClean. We got your message, and someone from our team will get back to you by the next business day.</p>
      <p>To make sure our replies reach you, please add <a href="mailto:info@gulfproclean.com" style="color:#153238">info@gulfproclean.com</a> to your contacts. If you don't see our reply in your inbox, check your spam or promotions folder.</p>
      <p>You can also see our services and get an instant quote at <a href="https://www.gulfproclean.com" style="color:#153238">www.gulfproclean.com</a>.</p>
      <p style="margin-top:24px">Gulf ProClean<br>Residential &amp; commercial cleaning, Pensacola to Panama City</p>
      <p style="color:#7a746a;font-size:12px;margin-top:24px">You're receiving this because this address was entered on the contact form at gulfproclean.com. If that wasn't you, you can ignore this email.</p>
    </div>
  `;
  const text = [
    textGreeting,
    '',
    'Thanks for reaching out to Gulf ProClean. We got your message, and someone from our team will get back to you by the next business day.',
    '',
    "To make sure our replies reach you, please add info@gulfproclean.com to your contacts. If you don't see our reply in your inbox, check your spam or promotions folder.",
    '',
    'You can also see our services and get an instant quote at www.gulfproclean.com.',
    '',
    'Gulf ProClean',
    'Residential & commercial cleaning, Pensacola to Panama City',
    '',
    "You're receiving this because this address was entered on the contact form at gulfproclean.com. If that wasn't you, you can ignore this email.",
  ].join('\n');

  return sendOutboundEmail(env, {
    to: email,
    toName: firstName || undefined,
    subject: 'We got your message - Gulf ProClean',
    html,
    text,
    replyTo: CONTACT_INBOX,
  }, { ...log, purpose: 'contact_auto_reply' });
}

// Sends one email to someone outside the business: Resend first, Brevo as
// the backup. Brevo is tried only when Resend is not configured, is at its
// free limit, or clearly REJECTED the email (an HTTP 4xx, e.g. the domain
// isn't verified there, the key is wrong, or Resend's own quota is used up).
// After a timeout, network error or 5xx, Resend may have sent it anyway, so
// Brevo is NOT tried; that would risk a duplicate.
//
// Pass log = { sql, purpose, contactMessageId } to record every attempt in
// the sent_emails table and to keep both services on their free plans (see
// functions/_lib/email-log.js): when Resend's free allowance is nearly used
// the email goes through Brevo, and when Brevo's is too, nothing is sent and
// the result is { status: 'skipped' }.
//
// The returned messageId is prefixed with the provider ("resend:" or
// "brevo:") so the contact_messages row shows which one delivered it.
export async function sendOutboundEmail(env, message, log = {}) {
  const { sql = null, purpose = 'other', contactMessageId = null } = log;
  const record = (provider, result, note) => logSentEmail(sql, {
    provider,
    status: logStatus(result),
    purpose,
    to: message.to,
    subject: message.subject,
    providerMessageId: result.messageId,
    contactMessageId,
    error: result.error,
    note,
  });

  const usage = await providerUsage(sql);

  let viaResend;
  if (resendWithinFreeLimit(usage, env)) {
    viaResend = await sendResendEmail(env, message);
    if (viaResend.status !== 'not_configured') await record('resend', viaResend);
    if (viaResend.status === 'sent') {
      if (freeLimitWarning(usage, env)) await sendFreeLimitAlert(env, sql, usage, 'warning');
      return { status: 'sent', messageId: `resend:${viaResend.messageId || ''}` };
    }
    if (viaResend.status === 'skipped') return viaResend;

    const resendRejected = viaResend.status === 'failed'
      && viaResend.httpStatus >= 400 && viaResend.httpStatus < 500;
    if (viaResend.status !== 'not_configured' && !resendRejected) {
      return { status: viaResend.status, error: `resend: ${viaResend.error || 'failed'}` };
    }
  } else {
    viaResend = { status: 'over_free_limit', error: 'free limit reached' };
  }

  const resendNote = viaResend.status === 'not_configured' ? '' : `resend: ${viaResend.error || 'failed'}`;

  if (!brevoWithinFreeLimit(usage, env)) {
    const error = [resendNote, 'brevo: free daily limit reached'].filter(Boolean).join('; ');
    await record('none', { status: 'skipped', error }, 'not sent, to stay on the free plans');
    // Resend is out too: over the site's cap, or Resend itself said 429 (its quota).
    if (viaResend.status === 'over_free_limit' || viaResend.httpStatus === 429) {
      await sendFreeLimitAlert(env, sql, usage, 'reached');
    }
    return { status: 'skipped', error };
  }

  const viaBrevo = await sendBrevoEmail(env, message);
  if (viaBrevo.status !== 'not_configured') {
    await record('brevo', viaBrevo, resendNote ? `used instead of Resend (${resendNote})` : null);
  }
  if (viaBrevo.status === 'sent') {
    if (freeLimitWarning(usage, env)) await sendFreeLimitAlert(env, sql, usage, 'warning');
    return {
      status: 'sent',
      messageId: `brevo:${viaBrevo.messageId || ''}`,
      ...(resendNote ? { error: `${resendNote} (sent through Brevo instead)` } : {}),
    };
  }
  if (viaBrevo.status === 'not_configured') {
    if (viaResend.status === 'over_free_limit') {
      const error = `${resendNote}; brevo: not configured`;
      await record('none', { status: 'skipped', error }, 'not sent, to stay on the free plans');
      return { status: 'skipped', error };
    }
    if (!resendNote) {
      await record('none', { status: 'not_configured' });
      return { status: 'not_configured' };
    }
    return { status: 'failed', error: resendNote };
  }
  return {
    status: viaBrevo.status,
    error: [resendNote, `brevo: ${viaBrevo.error || 'failed'}`].filter(Boolean).join('; '),
  };
}

// Emails the business inbox (through Gmail, which doesn't use Resend's or
// Brevo's allowance) about the free email limits, at most once per 24 hours
// per kind, and logs it in sent_emails as provider "gmail":
//   level 'warning' (purpose free_limit_warning): 80% of the free emails are
//                    used (see freeLimitWarning in email-log.js), so the owner
//                    can upgrade before anything stops.
//   level 'reached' (purpose free_limit_alert): BOTH limits are reached and
//                    website emails have stopped.
async function sendFreeLimitAlert(env, sql, usage, level) {
  if (!sql) return;
  const purpose = level === 'reached' ? 'free_limit_alert' : 'free_limit_warning';
  try {
    const recent = await sql`
      select 1 from sent_emails
      where purpose = ${purpose} and status = 'sent'
        and created_at > now() - interval '24 hours'
      limit 1
    `;
    if (recent.length > 0) return;
  } catch {
    return; // can't tell whether one was already sent; don't risk a flood
  }

  const caps = freeLimitCaps(env);
  const n = v => Number(v || 0).toLocaleString('en-US');
  const reached = level === 'reached';
  const subject = reached
    ? 'Action needed: upgrade your website email plan (Resend or Brevo)'
    : 'Heads up: your website emails are close to the free limits';
  const heading = reached
    ? "Your website's free email limits are used up"
    : "Your website's free email limits are almost used up";
  const lead = reached
    ? 'Both free email services the website uses have reached the limits the site keeps them under, so it has stopped sending emails to visitors to avoid any charges.'
    : 'The website has used about 80% of its free emails. When Resend runs out, Brevo takes over, and when both run out, the site stops sending emails to visitors to avoid any charges.';
  const impact = reached
    ? "<p><strong>What this affects:</strong> people who fill in the contact form don't get the automatic thank-you email. Their messages are still saved and still reach this inbox.</p>"
    : '<p><strong>Nothing has stopped yet.</strong> Upgrading now keeps the thank-you emails going without a gap.</p>';
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#153238;line-height:1.5">
      <h2 style="margin:0 0 8px">${heading}</h2>
      <p>${lead}</p>
      <table style="border-collapse:collapse;margin:12px 0;font-size:14px">
        <tr><td style="padding:4px 16px 4px 0">Resend, last 24 hours</td><td>${n(usage && usage.resendDay)} of ${n(caps.resendDaily)}</td></tr>
        <tr><td style="padding:4px 16px 4px 0">Resend, last 31 days</td><td>${n(usage && usage.resendMonth)} of ${n(caps.resendMonthly)}</td></tr>
        <tr><td style="padding:4px 16px 4px 0">Brevo, last 24 hours</td><td>${n(usage && usage.brevoDay)} of ${n(caps.brevoDaily)}</td></tr>
      </table>
      ${impact}
      <p><strong>To keep emails going, upgrade one subscription:</strong></p>
      <ul>
        <li>Resend: resend.com, Settings, Billing</li>
        <li>Brevo: app.brevo.com, My plan</li>
      </ul>
      <p>After upgrading, raise the site's limit to match the new plan in Cloudflare Pages, Settings, Variables and Secrets: RESEND_DAILY_CAP and RESEND_MONTHLY_CAP for Resend, or BREVO_DAILY_CAP for Brevo. Otherwise the site keeps stopping at the free limits.</p>
      <p style="color:#7a746a;font-size:12px">Sent automatically by gulfproclean.com, at most once a day.</p>
    </div>
  `;
  const outcome = await sendGmail(env, { to: CONTACT_INBOX, subject, html });
  await logSentEmail(sql, { provider: 'gmail', status: outcome, purpose, to: CONTACT_INBOX, subject });
}

// How one provider's result is written to sent_emails.status. A failure
// with no HTTP status (timeout, network error) or a 5xx may still have been
// delivered, so it is "uncertain" and counts toward the free limit.
function logStatus(result) {
  if (['sent', 'skipped', 'not_configured'].includes(result.status)) return result.status;
  return result.httpStatus >= 400 && result.httpStatus < 500 ? 'failed' : 'uncertain';
}

// Notifies the business inbox whenever a customer cancels a booking from
// My Account — the single self-serve cancellation path for every booking
// type (functions/api/bookings/[id]/cancel.js). Customers no longer see or
// request a specific refund amount (that changed from the original
// customer-facing "Request a refund" flow this replaced); `estimate` is the
// existing functions/_lib/refunds.js policy math, included here as a
// starting number FOR STAFF ONLY. Nothing is refunded automatically —
// issuing any refund is still a fully manual step in the Stripe dashboard.
export async function sendCancellationNotificationEmail(env, {
  customerEmail, firstName, lastName, phone, page, tier, address, bookingType, months, finalTotal,
  immediate, estimate,
}) {
  const pageLabel = page === 'residential' ? 'Residential' : 'Commercial';
  const billingLabel = billingLabelFor(bookingType, months);
  const fullName = [firstName, lastName].filter(Boolean).join(' ');
  const isOneTimeSurcharge = !!(estimate && estimate.cancellationSurcharge);

  const timingNote = immediate
    ? 'Canceled immediately — this was either a one-time booking or a committed-term subscription (no unused period to run out).'
    : 'Set to cancel at the end of the current billing period — no further charges after that.';

  const estimateRows = !estimate ? '' : isOneTimeSurcharge
    ? `
      ${row('Amount paid', money(estimate.remainingValue))}
      ${row('Less: $50 cancellation fee (policy)', estimate.cancellationSurcharge ? '−' + money(estimate.cancellationSurcharge) : null)}
      ${row('Suggested refund', money(estimate.refundAmount))}
    `
    : `
      ${row('Visits delivered / remaining', `${estimate.visitsDelivered} / ${estimate.visitsRemaining}`)}
      ${row('Remaining visits value', money(estimate.remainingValue))}
      ${row('Less: discount already applied', estimate.totalDiscount ? '−' + money(estimate.totalDiscount) : null)}
      ${row('Suggested refund', money(estimate.refundAmount))}
    `;

  const inner = `
    <p style="color:#3d4a4d;margin:0 0 4px">A customer canceled a booking from My Account.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
      ${row('Customer', fullName)}
      ${row('Email', customerEmail)}
      ${row('Phone', phone)}
      ${row('Service', `${tier} (${pageLabel})`)}
      ${row('Address', address)}
      ${row('Plan', billingLabel)}
      ${row('Last paid total', finalTotal !== undefined && finalTotal !== null ? money(finalTotal) : null)}
    </table>
    <p style="font-size:13px;color:#7a746a">${timingNote}</p>
    ${estimate ? `
      <h3 style="font-size:15px;margin:22px 0 6px">Suggested refund (staff reference only — not shown to the customer)</h3>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
        ${estimateRows}
      </table>
      <div style="border-left:3px solid #b68235;padding:10px 14px;background:#faf8f4;font-size:13.5px;color:#3d4a4d">
        This app never moves money and nothing here has been requested or promised to the customer. Decide whether a
        refund is owed, then issue it directly in the Stripe dashboard if so.
      </div>
    ` : ''}
  `;

  await sendGmail(env, {
    to: CONTACT_INBOX,
    subject: `Booking canceled: ${fullName || 'customer'} (${pageLabel})`,
    html: shell('Booking canceled', inner),
    replyTo: customerEmail || undefined,
  });
}

// Notifies the business inbox when a customer submits a plan-change request
// (functions/api/bookings/[id]/plan-change.js). Same "compute + record, a
// human executes" pattern as refund requests, and had the same visibility
// gap — nothing surfaced it until now.
export async function sendPlanChangeRequestNotificationEmail(env, {
  customerEmail, firstName, lastName, phone, page, tier, address,
  currentPlan, newPlan, priceDifference,
}) {
  const pageLabel = page === 'residential' ? 'Residential' : 'Commercial';
  const fullName = [firstName, lastName].filter(Boolean).join(' ');
  const diffLabel = priceDifference >= 0
    ? `${money(Math.abs(priceDifference))} additional charge`
    : `${money(Math.abs(priceDifference))} credit`;

  const inner = `
    <p style="color:#3d4a4d;margin:0 0 4px">A customer requested a plan change. Nothing has been charged or credited yet.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
      ${row('Customer', fullName)}
      ${row('Email', customerEmail)}
      ${row('Phone', phone)}
      ${row('Service', `${tier} (${pageLabel})`)}
      ${row('Address', address)}
      ${row('Plan change', `${currentPlan} → ${newPlan}`)}
      ${row('Difference', diffLabel)}
    </table>
    <div style="border-left:3px solid #b68235;padding:10px 14px;background:#faf8f4;font-size:13.5px;color:#3d4a4d">
      Review and process this on the Money requests screen in admin.html.
    </div>
  `;

  await sendGmail(env, {
    to: CONTACT_INBOX,
    subject: `Plan change requested: ${fullName || 'customer'} (${currentPlan} → ${newPlan})`,
    html: shell('Plan change requested', inner),
    replyTo: customerEmail || undefined,
  });
}

// -- Careers and vendors ---------------------------------------------------

function row(label, value) {
  if (value === null || value === undefined || value === '') return '';
  return `<tr><td style="padding:6px 12px 6px 0;color:#7a746a;vertical-align:top">${esc(label)}</td>` +
         `<td style="padding:6px 0;text-align:right">${esc(value)}</td></tr>`;
}

function shell(title, inner) {
  return `
    <div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#153238">
      <h2 style="margin:0 0 8px;font-weight:600">${esc(title)}</h2>
      ${inner}
      <p style="margin-top:28px;font-size:12px;color:#7a746a">Gulf ProClean — Pensacola to Panama City Beach</p>
    </div>
  `;
}

export async function sendApplicationNotificationEmail(env, a) {
  const employment = (a.employment || [])
    .filter(e => e && e.company)
    .map(e => `<li style="margin-bottom:6px">${esc(e.company)}${e.title ? ' — ' + esc(e.title) : ''}` +
               `${e.from || e.to ? ` <span style="color:#7a746a">(${esc(e.from || '?')} – ${esc(e.to || '?')})</span>` : ''}` +
               `${e.supervisor ? `<br><span style="color:#7a746a;font-size:13px">Supervisor: ${esc(e.supervisor)}</span>` : ''}` +
               `${e.do_not_contact ? '<br><span style="color:#b3261e;font-size:13px">Do not contact — still employed</span>' : ''}</li>`)
    .join('');

  const refs = (a.references || [])
    .filter(r => r && r.name)
    .map(r => `<li>${esc(r.name)}${r.relationship ? ' — ' + esc(r.relationship) : ''}${r.phone ? ' — ' + esc(r.phone) : ''}</li>`)
    .join('');

  const inner = `
    <p style="color:#3d4a4d;margin:0 0 4px">Applying for <strong>${esc(a.roleTitle)}</strong></p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
      ${row('Name', `${a.firstName} ${a.lastName}`)}
      ${row('Email', a.email)}
      ${row('Phone', a.phone)}
      ${row('City', a.city)}
      ${row('Employment type', a.employmentType)}
      ${row('Experience', a.yearsExperience)}
      ${row('Earliest start', a.startDate)}
      ${row('Days', (a.days || []).join(', '))}
      ${row('Shifts', (a.shifts || []).join(', '))}
      ${row('Heard about us', a.source)}
      ${a.resumeUrl ? row('Résumé', a.resumeUrl) : ''}
    </table>
    ${a.convicted === true
      ? `<div style="border-left:3px solid #b68235;padding:10px 14px;background:#faf8f4;font-size:13.5px;color:#3d4a4d">
           <strong>Answered yes to the criminal history question.</strong> Assess this individually — the offense,
           how long ago, and whether it relates to this role. It is not an automatic disqualification.
         </div>`
      : ''}
    ${employment ? `<h3 style="font-size:15px;margin:22px 0 6px">Employment history</h3><ul style="font-size:14px;color:#3d4a4d;padding-left:18px;margin:0">${employment}</ul>` : ''}
    ${refs ? `<h3 style="font-size:15px;margin:22px 0 6px">References</h3><ul style="font-size:14px;color:#3d4a4d;padding-left:18px;margin:0">${refs}</ul>` : ''}
    ${a.notes ? `<h3 style="font-size:15px;margin:22px 0 6px">Notes from the applicant</h3><p style="font-size:14px;color:#3d4a4d;white-space:pre-wrap;margin:0">${esc(a.notes)}</p>` : ''}
  `;

  await sendGmail(env, {
    to: CONTACT_INBOX,
    subject: `New application: ${a.roleTitle} — ${a.firstName} ${a.lastName}`,
    html: shell('New job application', inner),
    replyTo: a.email,
  });
}

export async function sendApplicationConfirmationEmail(env, a) {
  const inner = `
    <p style="color:#3d4a4d;line-height:1.6">Hi ${esc(a.firstName)} — thanks for applying for
      <strong>${esc(a.roleTitle)}</strong>. We have your application and someone will review it.</p>
    <p style="color:#3d4a4d;line-height:1.6">If your experience fits a role we are actively filling, we will
      call you within about five business days for a short phone conversation.</p>
    <p style="color:#3d4a4d;line-height:1.6"><strong>Nothing else is needed from you right now.</strong>
      Please do not send us a Social Security number, date of birth, or copies of any documents.
      If we make you a conditional offer, we will send a secure link for that — and not before.</p>
    <p style="color:#3d4a4d;line-height:1.6">Questions, or need an accommodation for any part of the process?
      Just reply to this email.</p>
  `;
  await sendGmail(env, {
    to: a.email,
    subject: `We received your application — ${a.roleTitle}`,
    html: shell('Application received', inner),
  });
}

export async function sendPrehireInviteEmail(env, { to, name, roleTitle, link }) {
  const inner = `
    <p style="color:#3d4a4d;line-height:1.6">Hi ${esc(name)} — congratulations. Your conditional offer for
      <strong>${esc(roleTitle)}</strong> is attached separately; this email is the secure link to the
      authorizations we need before your start date.</p>
    <p style="margin:24px 0"><a href="${esc(link)}"
      style="background:#b68235;color:#153238;font-weight:600;font-size:15px;padding:13px 26px;border-radius:3px;text-decoration:none;display:inline-block">Complete your authorizations</a></p>
    <p style="color:#3d4a4d;line-height:1.6;font-size:14px">The page asks you to read a disclosure and sign an
      authorization for a background check, and — if your role drives — for a driving record check.
      It takes about five minutes.</p>
    <p style="color:#3d4a4d;line-height:1.6;font-size:14px"><strong>It does not ask for your Social Security
      number or date of birth, and you should not send those to us.</strong> After you sign, the background
      check company will email you a link to its own secure portal for those. Your Form I-9 documents are
      shown in person on your first day.</p>
    <p style="color:#7a746a;font-size:13px;line-height:1.6">This link is personal to you — please don't forward it.
      If it doesn't work, reply to this email and we'll send a new one.</p>
  `;
  await sendGmail(env, { to, subject: `Next step for your Gulf ProClean offer — ${roleTitle}`, html: shell('Your conditional offer', inner) });
}

export async function sendPrehireCompletedEmail(env, s) {
  const inner = `
    <p style="color:#3d4a4d;margin:0 0 4px"><strong>${esc(s.name)}</strong> signed their pre-hire authorizations.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
      ${row('Role', s.roleTitle)}
      ${row('Email', s.email)}
      ${row('Background check authorized', 'Yes')}
      ${row('Driving record authorized', s.mvrAuthorized ? 'Yes' : 'Not authorized / not applicable')}
      ${row('Form I-9 acknowledged', 'Yes')}
      ${row('Confirmed start date', s.startDate || 'Not given')}
      ${row('Signed at', s.signedAt)}
    </table>
    <div style="border-left:3px solid #b68235;padding:10px 14px;background:#faf8f4;font-size:13.5px;color:#3d4a4d">
      You can now order the background check. If it comes back with something that makes you reconsider,
      send the pre-adverse action notice first — a copy of the report plus the FCRA Summary of Rights — and
      give at least five business days to respond before any final decision.
    </div>
  `;
  await sendGmail(env, { to: CONTACT_INBOX, subject: `Pre-hire authorizations signed — ${s.name}`, html: shell('Authorizations signed', inner), replyTo: s.email });
}

export async function sendPrehireCopyToCandidateEmail(env, s) {
  const inner = `
    <p style="color:#3d4a4d;line-height:1.6">This is your copy of what you signed on
      ${esc(new Date(s.signedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }))}.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
      ${row('Name signed', s.name)}
      ${row('Role', s.roleTitle)}
      ${row('Background check authorization', 'Signed')}
      ${row('Driving record authorization', s.mvrAuthorized ? 'Signed' : 'Not signed')}
      ${row('Form I-9 acknowledgement', 'Signed')}
      ${row('Confirmed start date', s.startDate || 'To be confirmed')}
    </table>
    <p style="color:#3d4a4d;line-height:1.6;font-size:14px">The background check company will email you a link
      to its own secure portal. We never see the identifiers you enter there.</p>
    <p style="color:#3d4a4d;line-height:1.6;font-size:14px">If anything in the report gives us pause, you will get
      a copy of it and a Summary of Your Rights under the Fair Credit Reporting Act, plus at least five business
      days to respond, before we make any final decision.</p>
    <p style="color:#3d4a4d;line-height:1.6;font-size:14px">You may revoke your authorization in writing at any
      time before the report is obtained by replying to this email.</p>
  `;
  await sendGmail(env, { to: s.email, subject: 'Your copy — Gulf ProClean pre-hire authorizations', html: shell('Your signed authorizations', inner) });
}

export async function sendVendorNotificationEmail(env, v) {
  const d = v.details || {};
  const flatRates = d.flat_rates ? `<h3 style="font-size:15px;margin:22px 0 6px">Flat-rate pricing</h3>
      <p style="font-size:14px;color:#3d4a4d;white-space:pre-wrap;margin:0">${esc(d.flat_rates)}</p>` : '';

  const inner = `
    <p style="color:#3d4a4d;margin:0 0 4px"><strong>${esc(v.businessName)}</strong> submitted pricing.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
      ${row('Contact', `${v.contactName}${d.contact_title ? ' (' + d.contact_title + ')' : ''}`)}
      ${row('Email', v.email)}
      ${row('Phone', v.phone)}
      ${row('Trades', (v.trades || []).join(', '))}
      ${row('Areas', (v.areas || []).join(', '))}
      ${row('Years in business', d.years_in_business)}
      ${row('Technicians', d.crew_size)}
      ${row('Licence required', d.license_required === 'yes' ? 'Yes' : 'No statewide licence')}
      ${row('Licence number', v.licenseNumber)}
      ${row('Issuing authority', v.licenseAuthority)}
      ${row('Licence expires', v.licenseExpires)}
      ${row('GL carrier', d.gl_carrier)}
      ${row('GL limit', d.gl_limit)}
      ${row('GL expires', d.gl_expires)}
      ${row("Workers' comp", d.workers_comp === 'covered' ? 'Carries coverage'
              : d.workers_comp === 'exempt' ? 'Holds Florida exemption' : d.workers_comp)}
      ${row('Tech background screening', d.tech_screening)}
      ${row('Hourly rate', v.hourlyRate !== null && v.hourlyRate !== undefined ? '$' + v.hourlyRate : null)}
      ${row('After hours', d.afterhours_rate ? '$' + d.afterhours_rate : null)}
      ${row('Emergency', d.emergency_rate ? '$' + d.emergency_rate : null)}
      ${row('Trip fee', d.trip_fee ? '$' + d.trip_fee : null)}
      ${row('Materials markup', d.materials_markup ? d.materials_markup + '%' : null)}
      ${row('Response — routine', d.response_routine)}
      ${row('Response — emergency', d.response_emergency)}
      ${row('Payment terms', d.payment_terms)}
      ${row('Warranty', d.warranty)}
      ${row('Prices hold for', d.price_validity)}
    </table>
    ${flatRates}
    ${d.notes ? `<h3 style="font-size:15px;margin:22px 0 6px">Notes</h3><p style="font-size:14px;color:#3d4a4d;white-space:pre-wrap;margin:0">${esc(d.notes)}</p>` : ''}
    <div style="border-left:3px solid #b68235;padding:10px 14px;background:#faf8f4;font-size:13.5px;color:#3d4a4d;margin-top:22px">
      Before approving: verify the licence with the issuing authority yourself, collect the certificate of
      insurance and the workers' comp certificate or exemption, and get the W-9. The admin screen will not let
      you approve until those are marked done.
    </div>
  `;

  await sendGmail(env, {
    to: CONTACT_INBOX,
    subject: `Vendor pricing: ${v.businessName} — ${(v.trades || []).slice(0, 3).join(', ')}`,
    html: shell('New vendor submission', inner),
    replyTo: v.email,
  });
}

export async function sendVendorConfirmationEmail(env, v) {
  const inner = `
    <p style="color:#3d4a4d;line-height:1.6">Thanks — we have ${esc(v.businessName)}'s pricing.</p>
    <p style="color:#3d4a4d;line-height:1.6">We will verify your licence with the issuing authority and review your
      rates, usually within two to three business days. If it looks like a fit, we will email you for your
      certificate of insurance, your workers' compensation certificate or exemption, and your W-9, and set up a
      short call about terms.</p>
    <p style="color:#3d4a4d;line-height:1.6"><strong>Nothing else is needed right now, and we will never ask for
      bank details by email.</strong></p>
    <p style="color:#3d4a4d;line-height:1.6">If your licence or insurance changes before you hear from us, reply
      here and let us know.</p>
  `;
  await sendGmail(env, { to: v.email, subject: 'We received your pricing — Gulf ProClean', html: shell('Vendor submission received', inner) });
}
