import { neon } from '@neondatabase/serverless';
import { checkRateLimit } from '../../_lib/rate-limit.js';
import { timingSafeEqualString } from '../../_lib/auth.js';
import { sendPhoneLeadNotificationEmail } from '../../_lib/email.js';
import {
  parseToolRequest, normalizeLead, pickCallerType, buildSummary, summaryLines, parseDestinations, formatToolResponse,
} from '../../_lib/voice-lead.js';

// /api/voice/lead: the AI phone assistant's save_lead tool.
//
// The voice platform (Vapi, Retell or ElevenLabs; see docs/voice-agent/)
// calls this once near the end of a call with the details the caller gave.
// The caller's short summary (a customer lead or a job applicant) is saved in Neon (phone_leads), and also emailed
// to the business inbox when VOICE_LEAD_DESTINATIONS includes "email".
//
// Only the voice platform may call it: every request must carry the shared
// secret VOICE_AGENT_SECRET (set in Cloudflare Pages and in the platform's
// tool settings) in an X-GPC-Voice-Secret, X-Vapi-Secret or
// "Authorization: Bearer" header. Until that secret is set the endpoint is
// off and answers 503.

const MAX_BODY = 256 * 1024; // Vapi sends the whole call object with each tool call.

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function presentedSecret(request) {
  const h = request.headers;
  const auth = h.get('authorization') || '';
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  return (h.get('x-gpc-voice-secret') || h.get('x-vapi-secret') || '').trim();
}

export function authorized(env, request) {
  const secret = env.VOICE_AGENT_SECRET;
  if (typeof secret !== 'string' || secret.length < 24) return null; // off
  return timingSafeEqualString(presentedSecret(request), secret);
}

export async function onRequestPost({ env, request }) {
  const ok = authorized(env, request);
  if (ok === null) return json({ error: 'phone assistant not configured' }, 503);
  if (!ok) return json({ error: 'unauthorized' }, 401);

  const len = Number(request.headers.get('content-length') || 0);
  if (len > MAX_BODY) return json({ error: 'too large' }, 413);
  let body;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ error: 'too large' }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'invalid json' }, 400);
  }

  const parsed = parseToolRequest(body);
  if (parsed.ignorable) return json({ ok: true });
  if (parsed.error) return json({ error: parsed.error }, 400);

  const { lead, error } = normalizeLead(parsed.args, parsed);
  if (error) return json(formatToolResponse(parsed.platform, parsed.toolCallId, false, pickCallerType(parsed.args && parsed.args.caller_type)));

  const sql = neon(env.DATABASE_URL);
  // A small business gets a handful of calls an hour; this only stops a
  // leaked secret from filling the table.
  if (!(await checkRateLimit(sql, 'voice-lead', 3600, 120))) {
    return json(formatToolResponse(parsed.platform, parsed.toolCallId, false, lead.caller_type));
  }

  const summary = buildSummary(lead);
  let sendEmail = parseDestinations(env.VOICE_LEAD_DESTINATIONS).includes('email');
  const n = v => (v ? v : null);
  let saved = false;
  let leadId = null;
  try {
    const rows = await sql`
      insert into phone_leads (platform, call_id, caller_type, name, callback_number, caller_id, city, address,
        property_type, service_type, service, size, frequency, timing, email, notes, lead_source, source_detail, line, summary)
      values (${n(lead.platform)}, ${n(lead.call_id)}, ${lead.caller_type}, ${n(lead.name)}, ${n(lead.callback_number)}, ${n(lead.caller_id)},
        ${n(lead.city)}, ${n(lead.address)}, ${n(lead.property_type)}, ${n(lead.service_type)}, ${n(lead.service)}, ${n(lead.size)},
        ${n(lead.frequency)}, ${n(lead.timing)}, ${n(lead.email)}, ${n(lead.notes)},
        ${n(lead.lead_source)}, ${n(lead.source_detail)}, ${n(lead.line)}, ${summary})
      on conflict (platform, call_id) where call_id is not null and call_id <> '' do update set
        caller_type = excluded.caller_type, name = excluded.name, callback_number = excluded.callback_number, caller_id = excluded.caller_id,
        city = excluded.city, address = excluded.address, property_type = excluded.property_type,
        service_type = excluded.service_type,
        service = excluded.service, size = excluded.size, frequency = excluded.frequency,
        timing = excluded.timing, email = excluded.email, notes = excluded.notes,
        lead_source = excluded.lead_source, source_detail = excluded.source_detail, line = excluded.line,
        summary = excluded.summary
      returning id, (xmax = 0) as inserted
    `;
    saved = rows.length > 0;
    leadId = saved ? rows[0].id : null;
    // A repeated save for the same call updates the row but doesn't email twice.
    if (saved && !rows[0].inserted) sendEmail = false;
  } catch {
    // phone_leads missing (migrations 041/042 not run yet) or a database hiccup:
    // keep the lead where website messages already go, so it isn't lost.
    try {
      await sql`
        insert into contact_messages (page, name, email, phone, message)
        values (${lead.caller_type === 'job_applicant' ? 'phone-careers' : 'phone'}, ${lead.name || 'Phone caller'}, ${lead.email || ''}, ${n(lead.callback_number)}, ${summary})
      `;
      saved = true;
    } catch {
      saved = false;
    }
  }

  if (sendEmail) {
    const status = await sendPhoneLeadNotificationEmail(env, { name: lead.name, rows: summaryLines(lead), applicant: lead.caller_type === 'job_applicant' });
    if (status === 'sent') saved = true;
    if (leadId) {
      try { await sql`update phone_leads set email_status = ${status} where id = ${leadId}`; } catch { /* best effort */ }
    }
  }

  return json(formatToolResponse(parsed.platform, parsed.toolCallId, saved, lead.caller_type));
}
