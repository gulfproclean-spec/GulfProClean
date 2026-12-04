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
export const SERVICE_TYPES = ['residential', 'commercial'];
// Who the call was from. Customers are the usual lead; job applicants are
// people who called to ask about working for Gulf ProClean. Salespeople and
// vendors are never saved (the assistant points them to the website).
export const CALLER_TYPES = ['customer', 'job_applicant'];
export const LEAD_SOURCES = ['google', 'facebook', 'instagram', 'tiktok', 'youtube', 'nextdoor', 'yelp',
  'website', 'referral', 'flyer', 'repeat_customer', 'other'];

// The published business number. Google Voice forwards it to the
// assistant's own number, so a call that shows these digits anywhere in the
// platform's call record (outside the caller's own number) came in on the
// business line. Not every carrier passes the forwarding number along, so
// a call without them is labeled as the assistant's own line.
// The business number written any common way: +18506775077, 850-677-5077,
// (850) 677 5077, sip:+18506775077@..., with no other digit touching it.
const BUSINESS_LINE_RE = /(?<![0-9])(?:\+?1[\s.-]?)?\(?850\)?[\s.-]?677[\s.-]?5077(?![0-9])/;

// Where a lead summary goes. Every summary is saved in Neon (phone_leads,
// migrations/041_phone_leads.sql). Setting VOICE_LEAD_DESTINATIONS to
// "neon,email" in Cloudflare also emails each one to the business inbox.
// Unknown names are ignored, and Neon is always kept.
export const DESTINATIONS = ['neon', 'email'];
export const DEFAULT_DESTINATIONS = ['neon'];

const LIMITS = {
  name: 80, callback_number: 40, city: 80, address: 160, property_type: 40,
  service: 120, size: 120, frequency: 40, timing: 120, email: 120, notes: 500,
  heard_from: 60, heard_from_detail: 120,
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

// Residential or commercial. Homes, Airbnbs and other rentals are
// residential; any business is commercial. Falls back to the property type
// when the tool didn't send it.
export function pickServiceType(v, propertyType) {
  const t = cleanField(v, 60).toLowerCase();
  if (t) {
    if (/commercial|business|office|store|retail|restaurant|medical|church|school|gym|warehouse/.test(t)) return 'commercial';
    if (/residential|home|house|condo|apartment|townhome|airbnb|vrbo|rental|vacation|short.?term/.test(t)) return 'residential';
  }
  if (propertyType === 'home' || propertyType === 'vacation_rental') return 'residential';
  if (propertyType === 'business') return 'commercial';
  return '';
}

// How the caller heard about the business, as one of LEAD_SOURCES, from the
// tool's heard_from value and, failing that, the caller's own words.
export function pickSource(v, detail) {
  for (const raw of [v, detail]) {
    const t = cleanField(raw, 120).toLowerCase();
    if (!t) continue;
    const k = t.replace(/[\s-]+/g, '_');
    if (LEAD_SOURCES.includes(k)) return k;
    if (/google|search|maps|looked.?(it|you).?up|online search/.test(t)) return 'google';
    if (/facebook|\bfb\b|meta/.test(t)) return 'facebook';
    if (/instagram|\binsta\b|\big\b/.test(t)) return 'instagram';
    if (/tik.?tok/.test(t)) return 'tiktok';
    if (/you.?tube/.test(t)) return 'youtube';
    if (/next.?door/.test(t)) return 'nextdoor';
    if (/yelp/.test(t)) return 'yelp';
    if (/website|web.?site|gulfproclean|\bonline\b|\bsite\b|internet/.test(t)) return 'website';
    if (/friend|neighbo|family|cousin|sister|brother|mom|dad|coworker|co.worker|referr|recommend|word of mouth|told me/.test(t)) return 'referral';
    if (/flyer|flier|door.?hanger|postcard|card|brochure|mailer/.test(t)) return 'flyer';
    if (/already.*customer|existing customer|used you before|current customer|repeat|returning/.test(t)) return 'repeat_customer';
    if (/^(not sure|don'?t know|no idea|can'?t remember|unknown|n\/?a|none)$/.test(t)) continue;
    return 'other';
  }
  return '';
}

// Customer unless the tool says (in any wording) the caller wants a job.
export function pickCallerType(v) {
  const t = cleanField(v, 60).toLowerCase();
  if (!t) return 'customer';
  if (/job|applic|career|hir|employ|work for|position|recruit/.test(t)) return 'job_applicant';
  return 'customer';
}

// Which line a Vapi call came in on. The caller's own number is left out of
// the check, so someone calling from the business number isn't counted.
export function detectLine(call) {
  if (!call || typeof call !== 'object') return '';
  let text = '';
  try {
    const { customer, ...rest } = call;
    text = JSON.stringify(rest) || '';
  } catch { return ''; }
  if (text.length > 200000) text = text.slice(0, 200000);
  if (BUSINESS_LINE_RE.test(text)) return 'business_line';
  return 'assistant_line';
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
      line: detectLine(call),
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
export function normalizeLead(args, { callerNumber = '', callId = '', platform = '', line = '' } = {}) {
  const a = args || {};
  const lead = {
    caller_type: pickCallerType(a.caller_type),
    name: cleanField(a.name, LIMITS.name),
    callback_number: normalizePhone(cleanField(a.callback_number, LIMITS.callback_number)),
    caller_id: normalizePhone(callerNumber),
    city: cleanField(a.city, LIMITS.city),
    address: cleanField(a.address, LIMITS.address),
    property_type: pickEnum(a.property_type, PROPERTY_TYPES),
    service_type: '',
    service: cleanField(a.service, LIMITS.service),
    size: cleanField(a.size, LIMITS.size),
    frequency: pickEnum(a.frequency, FREQUENCIES),
    timing: cleanField(a.timing, LIMITS.timing),
    email: '',
    notes: cleanField(a.notes, LIMITS.notes),
    lead_source: pickSource(a.heard_from, a.heard_from_detail),
    source_detail: cleanField(a.heard_from_detail, LIMITS.heard_from_detail),
    line: line === 'business_line' || line === 'assistant_line' ? line : '',
    call_id: cleanField(callId, 100),
    platform: cleanField(platform, 20),
  };
  lead.service_type = pickServiceType(a.service_type, lead.property_type);
  // An applicant isn't asking for cleaning, so no property or service type.
  if (lead.caller_type === 'job_applicant') {
    lead.service_type = '';
    lead.property_type = '';
    lead.frequency = '';
  }
  const email = cleanField(a.email, LIMITS.email).toLowerCase().replace(/\s+/g, '');
  if (EMAIL_RE.test(email)) lead.email = email;
  // The number to call back: what the caller said, else the caller ID.
  if (!lead.callback_number) lead.callback_number = lead.caller_id;
  if (!lead.name && !lead.callback_number) return { error: 'need a name or a callback number' };
  return { lead };
}

export const SOURCE_LABELS = {
  google: 'Google', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube',
  nextdoor: 'Nextdoor', yelp: 'Yelp', website: 'Website', referral: 'Referral (friend, neighbor, family)',
  flyer: 'Flyer or card', repeat_customer: 'Existing customer', other: 'Other',
};
export const SERVICE_TYPE_LABELS = { residential: 'Residential', commercial: 'Commercial' };
export const LINE_LABELS = {
  business_line: 'Business line (850)', assistant_line: 'Assistant line (904)',
};

const LABELS = {
  home: 'Home', business: 'Business', vacation_rental: 'Vacation rental', other: 'Other',
  one_time: 'One time', weekly: 'Weekly', biweekly: 'Every two weeks', monthly: 'Monthly', not_sure: 'Not sure yet',
};

// The short structured summary every call ends with. Stored on the
// phone_leads row and used as the email body when email is turned on.
export function summaryLines(lead) {
  if (lead.caller_type === 'job_applicant') return applicantLines(lead);
  const rows = [
    ['Name', lead.name || 'Not given'],
    ['Callback', formatPhone(lead.callback_number) || 'Not given'],
  ];
  if (lead.caller_id && lead.caller_id !== lead.callback_number) rows.push(['Caller ID', formatPhone(lead.caller_id)]);
  rows.push(
    ['Area', [lead.city, lead.address].filter(Boolean).join(', ') || 'Not given'],
    ['Type', SERVICE_TYPE_LABELS[lead.service_type] || 'Not given'],
    ['Property', LABELS[lead.property_type] || 'Not given'],
    ['Service', lead.service || 'Not given'],
    ['Size', lead.size || 'Not given'],
    ['How often', LABELS[lead.frequency] || 'Not given'],
    ['Start', lead.timing || 'Not given'],
  );
  const heard = SOURCE_LABELS[lead.lead_source];
  rows.push(['Heard about us', heard
    ? (lead.source_detail && lead.source_detail.toLowerCase() !== heard.toLowerCase() ? `${heard} (${lead.source_detail})` : heard)
    : (lead.source_detail || 'Not given')]);
  if (lead.line) rows.push(['Line', LINE_LABELS[lead.line]]);
  if (lead.email) rows.push(['Email', lead.email]);
  if (lead.notes) rows.push(['Notes', lead.notes]);
  if (lead.call_id) rows.push(['Call ID', lead.call_id]);
  return rows;
}

// The same summary for someone who called about a job: the kind of work
// they want, their experience and when they can work.
function applicantLines(lead) {
  const rows = [
    ['Name', lead.name || 'Not given'],
    ['Callback', formatPhone(lead.callback_number) || 'Not given'],
  ];
  if (lead.caller_id && lead.caller_id !== lead.callback_number) rows.push(['Caller ID', formatPhone(lead.caller_id)]);
  rows.push(
    ['Lives in', lead.city || 'Not given'],
    ['Work wanted', lead.service || 'Not given'],
    ['Experience', lead.size || 'Not given'],
    ['Can start', lead.timing || 'Not given'],
  );
  const heard = SOURCE_LABELS[lead.lead_source];
  if (heard || lead.source_detail) rows.push(['Heard about us', heard || lead.source_detail]);
  if (lead.line) rows.push(['Line', LINE_LABELS[lead.line]]);
  if (lead.email) rows.push(['Email', lead.email]);
  if (lead.notes) rows.push(['Notes', lead.notes]);
  if (lead.call_id) rows.push(['Call ID', lead.call_id]);
  return rows;
}

export function buildSummary(lead) {
  const title = lead.caller_type === 'job_applicant' ? 'Phone job applicant (AI assistant)' : 'Phone lead (AI assistant)';
  return [title, ...summaryLines(lead).map(([k, v]) => `${k}: ${v}`)].join('\n');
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
export function formatToolResponse(platform, toolCallId, ok, callerType = 'customer') {
  const applicant = callerType === 'job_applicant';
  const result = applicant
    ? (ok
      ? 'Saved. Tell the caller their information is with the hiring team, someone will reach out if there\'s a good fit, and they can also apply anytime at gulfproclean.com under Careers. Then thank them and say goodbye.'
      : 'Not saved to the system, but the call log keeps the details. Tell the caller the hiring team will get their message, and they can also apply at gulfproclean.com under Careers. Then thank them and say goodbye.')
    : ok
    ? 'Saved. Tell the caller it\'s all set: a Gulf ProClean team member will reach out, at one of the times they gave or at the next available time, with a personalized quote or more information. Then thank them and say goodbye.'
    : 'Not saved to the system, but the call log keeps the details. Tell the caller a Gulf ProClean team member will follow up with them, then thank them and say goodbye.';
  if (platform === 'vapi') return { results: [{ toolCallId: toolCallId || '', result }] };
  return { ok: !!ok, result };
}
