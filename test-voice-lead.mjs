// Tests for the AI phone assistant's save_lead endpoint
// (functions/api/voice/lead.js, functions/_lib/voice-lead.js) and for its
// prompt (docs/voice-agent/prompt.md) staying in step with the website chat.
//
//   node test-voice-lead.mjs
//
// The Neon driver is replaced by a stub (no install, no database), so this
// runs anywhere with plain Node.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const STUB = `
export function neon() {
  const sql = (strings, ...values) => globalThis.__sqlHandler(strings.join('?'), values);
  return sql;
}`;
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (spec === '@neondatabase/serverless') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(STUB)}), shortCircuit: true };
  return next(spec, ctx);
}`));

const L = await import('./functions/_lib/voice-lead.js');
const { onRequestPost } = await import('./functions/api/voice/lead.js');

let passed = 0;
function t(name, fn) {
  return Promise.resolve().then(fn).then(() => { passed++; }, e => { console.error('FAIL', name); throw e; });
}

// ---- parsing the three platforms ---------------------------------------
const ARGS = { name: 'Dana Smith', callback_number: '(850) 555-0134', city: 'Destin', property_type: 'home', service: 'deep clean', size: '3 bed 2 bath', frequency: 'biweekly', timing: 'next week' };

await t('vapi tool call', () => {
  const p = L.parseToolRequest({ message: { type: 'tool-calls', call: { id: 'call_1', customer: { number: '+18505550199' } },
    toolCallList: [{ id: 'tc_1', type: 'function', function: { name: 'save_lead', arguments: JSON.stringify(ARGS) } }] } });
  assert.equal(p.platform, 'vapi'); assert.equal(p.toolCallId, 'tc_1'); assert.equal(p.callId, 'call_1');
  assert.equal(p.callerNumber, '+18505550199'); assert.equal(p.args.name, 'Dana Smith');
});
await t('vapi object arguments and toolWithToolCallList', () => {
  const p = L.parseToolRequest({ message: { type: 'tool-calls', toolWithToolCallList: [{ toolCall: { id: 'x', function: { name: 'save_lead', arguments: ARGS } } }] } });
  assert.equal(p.platform, 'vapi'); assert.equal(p.args.city, 'Destin');
});
await t('vapi other message types are ignorable', () => {
  assert.ok(L.parseToolRequest({ message: { type: 'status-update' } }).ignorable);
});
await t('vapi other tool is rejected', () => {
  assert.ok(L.parseToolRequest({ message: { type: 'tool-calls', toolCallList: [{ id: 'a', function: { name: 'other', arguments: {} } }] } }).error);
});
await t('retell custom function', () => {
  const p = L.parseToolRequest({ name: 'save_lead', args: ARGS, call: { call_id: 'r1', from_number: '+18505550199' } });
  assert.equal(p.platform, 'retell'); assert.equal(p.callId, 'r1'); assert.equal(p.callerNumber, '+18505550199');
  assert.ok(L.parseToolRequest({ name: 'other', args: ARGS }).error);
});
await t('elevenlabs flat body', () => {
  const p = L.parseToolRequest({ ...ARGS, caller_number: '+18505550199', call_id: 'conv_9' });
  assert.equal(p.platform, 'direct'); assert.equal(p.callId, 'conv_9');
});
await t('junk bodies', () => {
  for (const b of [null, [], 'x', 5]) assert.ok(L.parseToolRequest(b).error);
  assert.ok(L.parseToolRequest({ message: { type: 'tool-calls', toolCallList: [{ id: 'a', function: { name: 'save_lead', arguments: '{bad' } }] } }).error);
});

// ---- cleaning ------------------------------------------------------------
await t('phone numbers', () => {
  assert.equal(L.normalizePhone('(850) 555-0134'), '+18505550134');
  assert.equal(L.normalizePhone('1 850 555 0134'), '+18505550134');
  assert.equal(L.normalizePhone('+18505550134'), '+18505550134');
  for (const bad of ['555-0134', '0505550134', '8501550134', '+448505550134', '', 'abc']) assert.equal(L.normalizePhone(bad), '', bad);
  assert.equal(L.formatPhone('+18505550134'), '(850) 555-0134');
});
await t('fields are cleaned, clipped and masked', () => {
  const { lead } = L.normalizeLead({ ...ARGS, name: 'Dana\u0000 <b>Smith</b>\n\n', notes: 'card 4111 1111 1111 1111 ssn 123-45-6789 ' + 'x'.repeat(900),
    email: ' Dana@Example.COM ', property_type: 'Airbnb', frequency: 'every other week' });
  assert.equal(lead.name, 'Dana <b>Smith</b>');
  assert.ok(!/4111|6789/.test(lead.notes)); assert.ok(lead.notes.length <= 500);
  assert.equal(lead.email, 'dana@example.com');
  assert.equal(lead.property_type, 'vacation_rental'); assert.equal(lead.frequency, 'biweekly');
});
await t('enum mapping', () => {
  const m = (pt, f) => L.normalizeLead({ name: 'A', property_type: pt, frequency: f }).lead;
  assert.equal(m('office', 'weekly').property_type, 'business'); assert.equal(m('office', 'weekly').frequency, 'weekly');
  assert.equal(m('condo', 'once').frequency, 'one_time'); assert.equal(m('condo', 'once').property_type, 'home');
  assert.equal(m('boat', 'monthly').property_type, 'other'); assert.equal(m('', 'dunno').frequency, 'not_sure');
  assert.equal(m(undefined, undefined).property_type, '');
});
await t('bad email dropped, caller ID fills callback', () => {
  const { lead } = L.normalizeLead({ name: 'A', email: 'dana at gmail' }, { callerNumber: '+18505550199' });
  assert.equal(lead.email, ''); assert.equal(lead.callback_number, '+18505550199');
});
await t('needs a name or a number', () => {
  assert.ok(L.normalizeLead({ city: 'Destin' }).error);
  assert.ok(L.normalizeLead({ city: 'Destin' }, { callerNumber: '+18505550199' }).lead);
});
await t('summary', () => {
  const { lead } = L.normalizeLead(ARGS, { callerNumber: '+18505550199', callId: 'call_1', platform: 'vapi' });
  const s = L.buildSummary(lead);
  assert.match(s, /^Phone lead \(AI assistant\)\nName: Dana Smith\nCallback: \(850\) 555-0134\nCaller ID: \(850\) 555-0199\nArea: Destin/);
  assert.match(s, /How often: Every two weeks/); assert.match(s, /Call ID: call_1$/);
  assert.ok(s.length < 2000);
});
await t('lead source', () => {
  const src = (h, d) => L.normalizeLead({ name: 'A', heard_from: h, heard_from_detail: d }).lead;
  assert.equal(src('google').lead_source, 'google');
  assert.equal(src('', 'my neighbor told me').lead_source, 'referral');
  assert.equal(src('', 'saw a video on TikTok').lead_source, 'tiktok');
  assert.equal(src('', 'a door hanger').lead_source, 'flyer');
  assert.equal(src('', 'Nextdoor app').lead_source, 'nextdoor');
  assert.equal(src('', 'not sure').lead_source, '');
  assert.equal(src('', 'drove past the van').lead_source, 'other');
  assert.equal(src('bogus', '').lead_source, 'other');
  assert.equal(src('Facebook', 'Facebook').source_detail, 'Facebook');
  const s = L.buildSummary(src('referral', 'my neighbor Jane'));
  assert.match(s, /Heard about us: Referral \(friend, neighbor, family\) \(my neighbor Jane\)/);
  assert.match(L.buildSummary(src('', '')), /Heard about us: Not given/);
});
await t('residential or commercial', () => {
  const st = (v, pt) => L.normalizeLead({ name: 'A', service_type: v, property_type: pt }).lead.service_type;
  assert.equal(st('residential', 'home'), 'residential');
  assert.equal(st('commercial', 'business'), 'commercial');
  assert.equal(st('', 'vacation_rental'), 'residential');
  assert.equal(st('Airbnb', ''), 'residential');
  assert.equal(st('rentals', ''), 'residential');
  assert.equal(st('', 'business'), 'commercial');
  assert.equal(st('office', ''), 'commercial');
  assert.equal(st('', 'other'), '');
  assert.match(L.buildSummary(L.normalizeLead({ name: 'A', property_type: 'vacation_rental' }).lead), /Type: Residential\nProperty: Vacation rental/);
});
await t('which line', () => {
  assert.equal(L.detectLine({ phoneNumber: { number: '+19045260357' }, customer: { number: '+18506775077' } }), 'assistant_line');
  assert.equal(L.detectLine({ phoneCallProviderDetails: { sipHeaders: { Diversion: '<sip:+18506775077@carrier>' } } }), 'business_line');
  assert.equal(L.detectLine({ forwardedFrom: '+1 850 677 5077' }), 'business_line');
  assert.equal(L.detectLine({ note: '185067750770' }), 'assistant_line');
  assert.equal(L.detectLine({ id: 1, x: 2, transport: { headers: 'Diversion: <sip:+18506775077@c>;reason=unconditional' }, n: 3 }), 'business_line');
  assert.equal(L.detectLine({ a: '850', b: '677', c: '5077' }), 'assistant_line');
  assert.equal(L.detectLine(null), '');
  const p = L.parseToolRequest({ message: { type: 'tool-calls', call: { id: 'c', forwardedFrom: '+18506775077', customer: { number: '+18505550199' } },
    toolCallList: [{ id: 't', function: { name: 'save_lead', arguments: ARGS } }] } });
  assert.equal(p.line, 'business_line');
  const { lead } = L.normalizeLead(ARGS, p);
  assert.equal(lead.line, 'business_line'); assert.match(L.buildSummary(lead), /Line: Business line \(850\)/);
  assert.equal(L.normalizeLead(ARGS, { line: 'evil' }).lead.line, '');
});
await t('job applicants', () => {
  assert.equal(L.pickCallerType(''), 'customer');
  assert.equal(L.pickCallerType('job_applicant'), 'job_applicant');
  assert.equal(L.pickCallerType('looking for a job'), 'job_applicant');
  assert.equal(L.pickCallerType('customer'), 'customer');
  assert.equal(L.pickCallerType('bogus'), 'customer');
  const { lead } = L.normalizeLead({ caller_type: 'job_applicant', name: 'Sam Lee', city: 'Navarre', service: 'house cleaning',
    size: 'two years cleaning hotels', timing: 'next Monday', property_type: 'home', service_type: 'residential', notes: 'weekdays 8 to 3' },
    { callerNumber: '+18505550199' });
  assert.equal(lead.caller_type, 'job_applicant');
  assert.equal(lead.service_type, ''); assert.equal(lead.property_type, '');
  const s = L.buildSummary(lead);
  assert.match(s, /^Phone job applicant \(AI assistant\)\nName: Sam Lee\nCallback: \(850\) 555-0199\nLives in: Navarre\nWork wanted: house cleaning\nExperience: two years cleaning hotels\nCan start: next Monday/);
  assert.ok(!/Type:|Property:/.test(s));
  assert.match(L.buildSummary(L.normalizeLead(ARGS).lead), /^Phone lead/);
  assert.equal(L.normalizeLead(ARGS).lead.caller_type, 'customer');
  assert.match(L.formatToolResponse('vapi', 't', true, 'job_applicant').results[0].result, /^Saved.*hiring team.*Careers/);
  assert.match(L.formatToolResponse('vapi', 't', false, 'job_applicant').results[0].result, /Careers/);
  assert.match(L.formatToolResponse('vapi', 't', true).results[0].result, /personalized quote/);
});
await t('destinations', () => {
  assert.deepEqual(L.parseDestinations(undefined), ['neon']);
  assert.deepEqual(L.parseDestinations(''), ['neon']);
  assert.deepEqual(L.parseDestinations('neon,email'), ['neon', 'email']);
  assert.deepEqual(L.parseDestinations('email'), ['neon', 'email']);
  assert.deepEqual(L.parseDestinations('sheet, bogus'), ['neon']);
});
await t('responses', () => {
  assert.deepEqual(Object.keys(L.formatToolResponse('vapi', 'tc', true)), ['results']);
  assert.equal(L.formatToolResponse('vapi', 'tc', true).results[0].toolCallId, 'tc');
  assert.equal(L.formatToolResponse('retell', '', false).ok, false);
});

// ---- the endpoint, with a stubbed database --------------------------------
const SECRET = 's'.repeat(32);
let queries = [];
let failInsert = false;
let inserted = true;
globalThis.__sqlHandler = async (text, values) => {
  queries.push({ text, values });
  if (text.includes('rate_limit_hits')) return [{ count: 1 }];
  if (text.includes('insert into phone_leads')) {
    if (failInsert) throw new Error('relation "phone_leads" does not exist');
    return [{ id: 'lead-1', inserted }];
  }
  return [];
};
function req(body, headers = {}) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request('https://gulfproclean.com/api/voice/lead', { method: 'POST', body: raw, headers: { 'content-type': 'application/json', ...headers } });
}
const VAPI = { message: { type: 'tool-calls', call: { id: 'call_1', customer: { number: '+18505550199' } },
  toolCallList: [{ id: 'tc_1', function: { name: 'save_lead', arguments: ARGS } }] } };
const env = { VOICE_AGENT_SECRET: SECRET, DATABASE_URL: 'postgres://stub' };

await t('off until the secret is set', async () => {
  assert.equal((await onRequestPost({ env: {}, request: req(VAPI) })).status, 503);
  assert.equal((await onRequestPost({ env: { VOICE_AGENT_SECRET: 'short' }, request: req(VAPI) })).status, 503);
});
await t('wrong or missing secret', async () => {
  assert.equal((await onRequestPost({ env, request: req(VAPI) })).status, 401);
  assert.equal((await onRequestPost({ env, request: req(VAPI, { 'x-gpc-voice-secret': SECRET + 'x' }) })).status, 401);
});
await t('saves a Vapi lead in Neon', async () => {
  queries = [];
  const r = await onRequestPost({ env, request: req(VAPI, { 'x-vapi-secret': SECRET }) });
  assert.equal(r.status, 200);
  const out = await r.json();
  assert.equal(out.results[0].toolCallId, 'tc_1'); assert.match(out.results[0].result, /^Saved/);
  const ins = queries.find(q => q.text.includes('insert into phone_leads'));
  assert.ok(ins); assert.ok(ins.values.includes('Dana Smith')); assert.ok(ins.values.includes('+18505550134'));
  assert.ok(!queries.some(q => q.text.includes('email_status')), 'no email unless turned on');
});
await t('saves a job applicant with its type', async () => {
  queries = [];
  const body = { message: { type: 'tool-calls', call: { id: 'call_job', customer: { number: '+18505550199' } },
    toolCallList: [{ id: 'tc_j', function: { name: 'save_lead', arguments: { caller_type: 'job_applicant', name: 'Sam Lee', service: 'house cleaning' } } }] } };
  const out = await (await onRequestPost({ env, request: req(body, { 'x-vapi-secret': SECRET }) })).json();
  assert.match(out.results[0].result, /hiring team/);
  const ins = queries.find(q => q.text.includes('insert into phone_leads'));
  assert.ok(ins.text.includes('caller_type')); assert.ok(ins.values.includes('job_applicant'));
  assert.ok(ins.values.some(v => typeof v === 'string' && v.startsWith('Phone job applicant')));
});
await t('bearer and custom header work', async () => {
  for (const h of [{ authorization: 'Bearer ' + SECRET }, { 'x-gpc-voice-secret': SECRET }]) {
    assert.equal((await onRequestPost({ env, request: req({ ...ARGS, call_id: 'c2' }, h) })).status, 200);
  }
});
await t('falls back to contact_messages when phone_leads is missing', async () => {
  queries = []; failInsert = true;
  const out = await (await onRequestPost({ env, request: req(VAPI, { 'x-vapi-secret': SECRET }) })).json();
  failInsert = false;
  assert.match(out.results[0].result, /^Saved/);
  const fb = queries.find(q => q.text.includes('insert into contact_messages'));
  assert.ok(fb); assert.ok(fb.values.some(v => typeof v === 'string' && v.startsWith('Phone lead')));
});
await t('email only on a new row and only when turned on', async () => {
  queries = [];
  await onRequestPost({ env: { ...env, VOICE_LEAD_DESTINATIONS: 'neon,email' }, request: req(VAPI, { 'x-vapi-secret': SECRET }) });
  assert.ok(queries.some(q => q.text.includes('email_status')), 'email status recorded');
  queries = []; inserted = false;
  await onRequestPost({ env: { ...env, VOICE_LEAD_DESTINATIONS: 'neon,email' }, request: req(VAPI, { 'x-vapi-secret': SECRET }) });
  inserted = true;
  assert.ok(!queries.some(q => q.text.includes('email_status')), 'repeat save does not email again');
});
await t('bad input', async () => {
  const h = { 'x-gpc-voice-secret': SECRET };
  assert.equal((await onRequestPost({ env, request: req('{nope', h) })).status, 400);
  assert.equal((await onRequestPost({ env, request: req({ name: 'save_lead', args: 'x' }, h) })).status, 400);
  const out = await (await onRequestPost({ env, request: req({ city: 'Destin' }, h) })).json();
  assert.equal(out.ok, false, 'no name and no number is not saved');
  assert.equal((await onRequestPost({ env, request: req({ message: { type: 'end-of-call-report' } }, h) })).status, 200);
  assert.equal((await onRequestPost({ env, request: req({ name: 'x', pad: 'y'.repeat(300 * 1024) }, h) })).status, 413);
});

// ---- the prompt matches the website ------------------------------------
const prompt = readFileSync(new URL('./docs/voice-agent/prompt.md', import.meta.url), 'utf8');
const chat = readFileSync(new URL('./chat-assistant.js', import.meta.url), 'utf8');
await t('every served place is in the prompt', () => {
  const label = /var SERVED_LABEL = '([^']+)'/.exec(chat)[1];
  const places = label.replace(/[^;]*\(/g, '').split(/[,;)]+/).map(s => s.trim()).filter(Boolean);
  assert.ok(places.length > 20);
  for (const p of places) assert.ok(prompt.includes(p), 'prompt is missing ' + p);
});
await t('offer matches the chat', () => {
  const offer = /var NEW_CUSTOMER_OFFER = '([^']+)'/.exec(chat)[1].replace(/\\u2019/g, '’');
  assert.ok(prompt.includes('50% off their first visit') && offer.includes('50% off their first visit'));
  assert.ok(prompt.includes("It isn't available on one-time cleans or 6- and 12-month plans"));
});
await t('prompt has no dollar prices and says it is an AI', () => {
  assert.ok(!/\$\d/.test(prompt));
  assert.match(prompt, /this is the assistant/);
  assert.match(prompt, /say you're an automated assistant/);
  assert.match(prompt, /Never claim to be human/);
  assert.match(prompt, /5,000 square feet get a custom quote/);
  assert.match(prompt, /caller_type set to job_applicant/);
  assert.match(prompt, /about a job with us/);
});
await t('tool schema matches the code', () => {
  const tool = JSON.parse(readFileSync(new URL('./docs/voice-agent/save-lead-tool.json', import.meta.url), 'utf8'));
  assert.equal(tool.name, L.TOOL_NAME);
  assert.deepEqual(tool.parameters.properties.property_type.enum, L.PROPERTY_TYPES);
  assert.deepEqual(tool.parameters.properties.frequency.enum, L.FREQUENCIES);
  assert.deepEqual(tool.parameters.properties.caller_type.enum, L.CALLER_TYPES);
  assert.deepEqual(tool.parameters.properties.heard_from.enum, L.LEAD_SOURCES);
});

console.log(`${passed} voice lead checks passed`);
