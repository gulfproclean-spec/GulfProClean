// functions/_lib/voice-lead.js
// ---------------------------------------------------------------------------
// Pure helpers for the AI phone assistant's "save_lead" step
// (functions/api/voice/lead.js). No network or database calls here, so
// test-voice-lead.mjs can check every rule with plain Node.
//
// At the end of a call the phone assistant calls one tool, save_lead, with
// the few details it collected. The voice platforms wrap that call in
// different shapes, so parseToolRequest() accepts all three we document in
// docs/voice-agent/README.md:
//   - Vapi:        { message: { type: 'tool-calls', toolCallList: [...], call } }
//   - Retell:      { name, args, call: { call_id, from_number } }
//   - ElevenLabs:  the tool's parameters as a flat JSON body
// and formatToolResponse() answers in the shape each one expects.
//
// Everything a caller says reaches us as text a speech model wrote down, so
// every field is trimmed, stripped of control characters and clipped, and
// anything shaped like a card or Social Security number is masked (the
// assistant tells callers never to give those).
// ---------------------------------------------------------------------------

export const TOOL_NAME = 'save_lead';

export const PROPERTY_TYPES = ['home', 'business', 'vacation_rental', 'other'];
export const FREQUENCIES = ['one_time', 'weekly', 'biweekly', 'monthly', 'not_sure'];

// Where a lead summary goes. Every summary is saved in Neon (phone_leads,
// migrations/041_phone_leads.sql). Setting VOICE_LEAD_DESTINATIONS to
// "neon,email" in Cloudflare also emails each one to the business inbox.
// Unknown names are ignored, and Neon is always kept.
export const DESTINATIONS = ['neon', 'email'];
export const DEFAULT_DESTINATIONS = ['neon'];

const LIMITS = {
  name: 80, callback_number: 40, city: 80, address: 160, property_type: 40,
  service: 120, size: 120, frequency: 40, timing: 120, email: 120, notes: 500,
};

export function cleanField(v, max) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') v = String(v);
  if (typeof v !== 'string') return '';
  let t = v.replace(/[\u0000-\u001F\u007F‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/\b\d(?:[ -]?\d){12,18}\b/g, '[number removed]');
  t = t.replace(/\b\d{3}[ -]\d{2}[ -]\d{4}\b/g, '[number removed]');
  return t.slice(0, max);
}

// US phone numbers only, as the business serves the Florida Panhandle.
// Returns '+1XXXXXXXXXX' or '' when it isn't a usable US number.
export function normalizePhone(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  const digits = String(v).replace(/\D/g, '');
  let d = digits;
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  if (d.length !== 10) return '';
  if (d[0] === '0' || d[0] === '1' || d[3] === '0' || d[3] === '1') return '';
  return '+1' + d;
}

export function formatPhone(e164) {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164 || '');
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : '';
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,100}\.[a-z]{2,24}$/i;

function pickEnum(v, allowed) {
  const t = cleanField(v, 40).toLowerCase().replace(/[\s-]+/g, '_');
  if (allowed.includes(t)) return t;
  if (allowed === PROPERTY_TYPES) {
    if (/house|home|condo|apartment|residen|townhome/.test(t)) return 'home';
    if (/airbnb|vrbo|rental|turnover|short_term/.test(t)) return 'vacation_rental';
    if (/office|business|commercial|restaurant|retail|store|medical|church|school|gym/.test(t)) return 'business';
    return t ? 'other' : '';
  }
  if (allowed === FREQUENCIES) {
    if (/once|one_time|single|just_one/.test(t)) return 'one_time';
    if (/bi_?weekly|every_other|two_weeks|every_2/.test(t)) return 'biweekly';
    if (/weekly|every_week|once_a_week/.test(t)) return 'weekly';
    if (/month/.test(t)) return 'monthly';
    return t ? 'not_sure' : '';
  }
  return '';
}

function asObject(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  if (typeof v === 'string') {
    try { const o = JSON.parse(v); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; }
  }
  return null;
}

// Returns { platform, toolCallId, args, callId, callerNumber } or { error }.
export function parseToolRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'invalid body' };

  // Vapi
  if (body.message && typeof body.message === 'object') {
    const m = body.message;
    if (m.type && m.type !== 'tool-calls' && m.type !== 'function-call') return { error: 'unsupported message type', ignorable: true };
    const list = Array.isArray(m.toolCallList) ? m.toolCallList
      : Array.isArray(m.toolWithToolCallList) ? m.toolWithToolCallList.map(t => t && t.toolCall).filter(Boolean)
      : (m.functionCall ? [{ id: '', function: m.functionCall }] : []);
    const tc = list.find(t => t && t.function && t.function.name === TOOL_NAME);
    if (!tc) return { error: 'no save_lead call' };
    const args = asObject(tc.function.arguments || tc.function.parameters);
    if (!args) return { error: 'invalid arguments' };
    const call = m.call && typeof m.call === 'object' ? m.call : {};
    return {
      platform: 'vapi',
      toolCallId: typeof tc.id === 'string' ? tc.id.slice(0, 100) : '',
      args,
      callId: typeof call.id === 'string' ? call.id.slice(0, 100) : '',
      callerNumber: call.customer && typeof call.customer.number === 'string' ? call.customer.number : '',
    };
  }

  // Retell custom function
  if ('args' in body && (body.name === undefined || body.name === TOOL_NAME)) {
    const args = asObject(body.args);
    if (!args) return { error: 'invalid arguments' };
    const call = body.call && typeof body.call === 'object' ? body.call : {};
    return {
      platform: 'retell', toolCallId: '', args,
      callId: typeof call.call_id === 'string' ? call.call_id.slice(0, 100) : '',
      callerNumber: typeof call.from_number === 'string' ? call.from_number : '',
    };
  }
  if ('args' in body) return { error: 'no save_lead call' };

  // ElevenLabs server tool, or any client posting the fields directly.
  return {
    platform: 'direct', toolCallId: '', args: body,
    callId: typeof body.call_id === 'string' ? body.call_id.slice(0, 100) : '',
    callerNumber: typeof body.caller_number === 'string' ? body.caller_number : '',
  };
}

// Turns the tool's arguments into a clean lead. Returns { lead } or { error }.
export function normalizeLead(args, { callerNumber = '', callId = '', platform = '' } = {}) {
  const a = args || {};
  const lead = {
    name: cleanField(a.name, LIMITS.name),
    callback_number: normalizePhone(cleanField(a.callback_number, LIMITS.callback_number)),
    caller_id: normalizePhone(callerNumber),
    city: cleanField(a.city, LIMITS.city),
    address: cleanField(a.address, LIMITS.address),
    property_type: pickEnum(a.property_type, PROPERTY_TYPES),
    service: cleanField(a.service, LIMITS.service),
    size: cleanField(a.size, LIMITS.size),
    frequency: pickEnum(a.frequency, FREQUENCIES),
    timing: cleanField(a.timing, LIMITS.timing),
    email: '',
    notes: cleanField(a.notes, LIMITS.notes),
    call_id: cleanField(callId, 100),
    platform: cleanField(platform, 20),
  };
  const email = cleanField(a.email, LIMITS.email).toLowerCase().replace(/\s+/g, '');
  if (EMAIL_RE.test(email)) lead.email = email;
  // The number to call back: what the caller said, else the caller ID.
  if (!lead.callback_number) lead.callback_number = lead.caller_id;
  if (!lead.name && !lead.callback_number) return { error: 'need a name or a callback number' };
  return { lead };
}

const LABELS = {
  home: 'Home', business: 'Business', vacation_rental: 'Vacation rental', other: 'Other',
  one_time: 'One time', weekly: 'Weekly', biweekly: 'Every two weeks', monthly: 'Monthly', not_sure: 'Not sure yet',
};

// The short structured summary every call ends with. Stored on the
// phone_leads row and used as the email body when email is turned on.
export function summaryLines(lead) {
  const rows = [
    ['Name', lead.name || 'Not given'],
    ['Callback', formatPhone(lead.callback_number) || 'Not given'],
  ];
  if (lead.caller_id && lead.caller_id !== lead.callback_number) rows.push(['Caller ID', formatPhone(lead.caller_id)]);
  rows.push(
    ['Area', [lead.city, lead.address].filter(Boolean).join(', ') || 'Not given'],
    ['Property', LABELS[lead.property_type] || 'Not given'],
    ['Service', lead.service || 'Not given'],
    ['Size', lead.size || 'Not given'],
    ['How often', LABELS[lead.frequency] || 'Not given'],
    ['Start', lead.timing || 'Not given'],
  );
  if (lead.email) rows.push(['Email', lead.email]);
  if (lead.notes) rows.push(['Notes', lead.notes]);
  if (lead.call_id) rows.push(['Call ID', lead.call_id]);
  return rows;
}

export function buildSummary(lead) {
  return ['Phone lead (AI assistant)', ...summaryLines(lead).map(([k, v]) => `${k}: ${v}`)].join('\n');
}

export function parseDestinations(value) {
  if (typeof value !== 'string' || !value.trim()) return DEFAULT_DESTINATIONS.slice();
  const out = [];
  for (const part of value.toLowerCase().split(/[\s,]+/)) {
    if (DESTINATIONS.includes(part) && !out.includes(part)) out.push(part);
  }
  if (!out.includes('neon')) out.unshift('neon');
  return out;
}

// What the assistant hears back. Short, because it may read it aloud.
export function formatToolResponse(platform, toolCallId, ok) {
  const result = ok
    ? 'Saved. Tell the caller someone from Gulf ProClean will get back to them by the next business day, then say goodbye.'
    : 'Not saved. Apologize, ask the caller to visit gulfproclean.com or call back later, then say goodbye.';
  if (platform === 'vapi') return { results: [{ toolCallId: toolCallId || '', result }] };
  return { ok: !!ok, result };
}
