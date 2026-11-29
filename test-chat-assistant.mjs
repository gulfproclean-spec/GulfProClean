// Routing test for chat-assistant.js: common visitor questions must reach the
// right topic, answers may only link to known pages, and nothing it says may
// contain a dollar price except the $50 one-time cancellation fee that the
// Service Agreement on book.html states.
//
//   node test-chat-assistant.mjs
import './chat-assistant.js';
const C = globalThis.GPC_CHAT;

const CASES = [
  ['hi', 'greeting'], ['Hello there', 'greeting'],
  ['How much do you charge?', 'price'], ['how much for a 3 bedroom house', 'price'], ['whats the price per square foot', 'price'],
  ['do you offer free estimates', 'price'],
  ['Do you clean Airbnbs?', 'rental'], ['vacation rental turnover between guests', 'rental'], ['vrbo cleaning', 'rental'],
  ['I need a move out clean', 'move'], ['moving out end of lease', 'move'],
  ['whats included in a deep clean', 'tiers'], ['difference between essential and premium', 'tiers'],
  ['do you clean offices', 'commercial'], ['restaurant cleaning', 'commercial'], ['I manage an HOA', 'commercial'],
  ['what areas do you serve', 'area'], ['do you come to Destin?', 'area'], ['Do you service Crestview', 'area'], ['Pensacola', 'area'],
  ['how do I book', 'book'], ['can i schedule a cleaning for next week', 'book'],
  ['I need to reschedule', 'reschedule'], ['what is your cancellation policy', 'cancel'], ['can I get a refund', 'cancel'],
  ['are you open on saturday', 'hours'], ['business hours', 'hours'],
  ['can you come today', 'sameday'], ['same day cleaning', 'sameday'],
  ['how long does a cleaning take', 'duration'],
  ['I have two dogs', 'pets'], ['is that ok with pets', 'pets'],
  ['do I need to be home', 'access'], ['I have a lockbox', 'access'],
  ['how do i pay', 'payment'], ['do you take cash', 'payment'],
  ['do you bring your own supplies', 'ask_team'], ['are you insured', 'ask_team'], ['eco friendly products?', 'ask_team'],
  ['are you a real person', 'bot'], ['can I talk to someone', 'bot'], ['are you a bot', 'bot'],
  ['the cleaners missed my bathroom and I am not happy', 'complaint'], ['something was damaged', 'complaint'],
  ['any discounts?', 'discount'], ['first time customer deal', 'discount'], ['promo code', 'discount'],
  ['do you have weekly plans', 'plans'], ['biweekly cleaning', 'plans'], ['is there a contract', 'plans'],
  ['inside the oven and fridge', 'addons'], ['do you do pressure washing', 'addons'], ['window cleaning', 'addons'],
  ['are you hiring', 'jobs'], ['I want to apply for a job', 'jobs'], ['I am a subcontractor', 'vendor'],
  ['whats your phone number', 'contact'], ['forgot password', 'account'],
  ['thanks!', 'thanks'], ['veteran owned?', 'about'],
  ['hola cuanto cuesta limpiar mi casa', 'spanish'],
  ['what is the meaning of life', 'fallback'], ['asdfgh', 'fallback'],
  ['how much is an airbnb turnover', 'rental'], ['how much for my office', 'commercial'],
];

let fail = 0;
const PAGE_KEYS = new Set(Object.keys(C.pages));
function flat(bubbles) {
  return bubbles.map(b => b.map(p => typeof p === 'string' ? p : (PAGE_KEYS.has(p.link) ? (p.text || C.pages[p.link].text) : (fail++, console.log('UNKNOWN LINK', p), ''))).join('')).join(' | ');
}
for (const [q, want] of CASES) {
  const ctx = { side: null, misses: 0 };
  const r = C.reply(q, ctx);
  const bubbles = await Promise.resolve(r.bubbles);
  const text = flat(bubbles);
  if (r.topic !== want) { fail++; console.log(`FAIL "${q}" -> ${r.topic} (want ${want})`); }
  const dollars = (text.match(/\$\d+/g) || []).filter(d => d !== '$50');
  if (dollars.length) { fail++; console.log(`PRICE in "${q}": ${dollars}`); }
  if (/\b(I am|I'm) (a|an) (real )?(person|human)\b/i.test(text)) { fail++; console.log(`CLAIMS HUMAN "${q}"`); }
}
// Context: a commercial page gets the commercial estimator.
{ const ctx = { side: 'commercial', misses: 0 }; const r = C.reply('how much', ctx);
  if (!JSON.stringify(r.bubbles).includes('comQuote')) { fail++; console.log('FAIL commercial context'); } }
// Two misses in a row point to a person.
{ const ctx = { side: null, misses: 0 }; C.reply('zzz', ctx); const r = C.reply('qqq', ctx);
  if (!JSON.stringify(r.bubbles).includes('phone')) { fail++; console.log('FAIL second miss'); } }
// Personal details get a warning.
{ const r = C.reply('my number is 850-555-1234 call me', { side: null, misses: 0 });
  if (!JSON.stringify(r.bubbles).includes("don’t share personal")) { fail++; console.log('FAIL private info'); } }
// Every chip opens a topic.
for (const label of Object.keys(C.chips)) {
  const r = C.replyForChip(label, { side: null, misses: 0 });
  if (r.topic !== C.chips[label]) { fail++; console.log('FAIL chip', label); }
}
// Hours formatting.
const days = { mon:{enabled:true,start:'08:00',end:'17:00'}, tue:{enabled:true,start:'08:00',end:'17:00'}, wed:{enabled:true,start:'08:00',end:'17:00'},
  thu:{enabled:true,start:'08:00',end:'17:00'}, fri:{enabled:true,start:'08:00',end:'17:30'}, sat:{enabled:false,start:'09:00',end:'13:00'}, sun:{enabled:false,start:'09:00',end:'13:00'} };
const h = C.formatHours(days);
if (h !== 'Mon–Thu: 8 AM–5 PM\nFri: 8 AM–5:30 PM\nSat–Sun: Closed') { fail++; console.log('FAIL hours', JSON.stringify(h)); }
if (C.formatHours({}) !== null) { fail++; console.log('FAIL empty hours'); }
// Hostile input stays text (rendering uses textContent; here we just make sure nothing throws).
for (const q of ['<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', 'a'.repeat(5000), '', null, '‮\u0000']) {
  try { C.reply(q, { side: null, misses: 0 }); } catch (e) { fail++; console.log('THREW on', q, e.message); }
}
console.log(fail ? `${fail} failure(s)` : `all ${CASES.length} questions routed correctly`);
process.exit(fail ? 1 : 0);
