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
  ['whats included in a deep clean', 'tiers'], ['difference between essential and premium', 'compare'],
  ['do you clean offices', 'commercial'], ['restaurant cleaning', 'commercial'], ['I manage an HOA', 'commercial'],
  ['what areas do you serve', 'area'], ['do you come to Destin?', 'area'], ['Do you service Crestview', 'area'], ['Pensacola', 'area'],
  ['how do I book', 'book'], ['can i schedule a cleaning for next week', 'book'],
  ['I\'m a new customer', 'discount'],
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
  ["what's the difference between Essential and Preferred?", 'compare'], ['which plan is right for a 3-bedroom home?', 'compare'],
  ['monthly vs one-time?', 'compare'], ['which tier should I get for my restaurant', 'compare'], ['essential or premium', 'compare'],
  ['what plan do you recommend', 'compare'], ['is one time or biweekly better', 'compare'], ['compare your plans', 'compare'],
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
  if (!JSON.stringify(r.bubbles).includes('contact')) { fail++; console.log('FAIL second miss'); } }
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
// -- Plan comparisons -------------------------------------------------------
// Without the pricing engine, comparisons give no prices at all.
{ const r = C.reply('essential vs premium', { side: 'residential', misses: 0 });
  if (/\$\d/.test(flat(r.bubbles))) { fail++; console.log('FAIL compare shows a price without the pricing engine'); } }

// A follow-up with details gets a pick; an unrelated question doesn't.
{ const ctx = { side: null, misses: 0 };
  C.reply('which plan is right for a 3-bedroom home?', ctx);
  const r = C.reply('its our main home and we have 2 dogs', ctx);
  if (r.topic !== 'compare' || !/Preferred/.test(flat(r.bubbles))) { fail++; console.log('FAIL compare follow-up pick', flat(r.bubbles)); }
  const r2 = C.reply('are you insured', ctx);
  if (r2.topic !== 'ask_team') { fail++; console.log('FAIL follow-up should not swallow other questions'); } }
{ const r = C.reply('which tier should I get for my restaurant', { side: null, misses: 0 });
  if (!/My pick for you: Preferred/.test(flat(r.bubbles))) { fail++; console.log('FAIL restaurant pick'); } }
{ const r = C.reply('difference between a deep clean and a regular clean', { side: null, misses: 0 });
  if (/My pick/.test(flat(r.bubbles))) { fail++; console.log('FAIL "difference" question turned into a pick'); } }
{ const r = C.reply('I want to cancel, which plan is better', { side: null, misses: 0 });
  if (r.topic === 'compare') { fail++; console.log('FAIL cancel question treated as a comparison'); } }

// The words must match the tier and plan pages exactly (copied, not retyped).
import { readFileSync } from 'node:fs';
const TIERS = ['Essential', 'Preferred', 'Premium'];
for (const [side, file] of [['residential', 'residential-sections.jsx'], ['commercial', 'commercial-sections.jsx']]) {
  const src = readFileSync(new URL('./' + file, import.meta.url), 'utf8');
  const tiersBlock = src.slice(src.indexOf(side === 'residential' ? 'const RES_TIER_GROUPS' : 'const COM_TIER_GROUPS'), src.indexOf('function ServiceTiers'));
  const groups = [...tiersBlock.matchAll(/\["([^"]+)", \[([^\]]*)\]\]/g)].map(m => JSON.parse('[' + m[2] + ']'));
  const plansBlock = src.slice(src.indexOf('const subs = ['));
  if (groups.length !== 3) { fail++; console.log(`DRIFT ${side} tier lists not found`); }
  { const t = flat(C.reply('what is the difference between essential, preferred and premium?', { side, misses: 0 }).bubbles).toLowerCase();
    TIERS.forEach((tier, i) => (groups[i] || []).forEach(item => {
      if (!t.includes(item.toLowerCase())) { fail++; console.log(`FAIL ${side} chat compare misses ${tier} item: ${item}`); } }));
    if (!t.includes('everything in essential, plus') || !t.includes('everything in preferred, plus')) { fail++; console.log(`FAIL ${side} chat compare misses the build-up`, t); } }
  TIERS.forEach((tier, i) => {
    if (JSON.stringify(groups[i]) !== JSON.stringify(C.compareData.items[side][tier])) { fail++; console.log(`DRIFT ${side} ${tier} items`, groups[i]); }
    const audience = (plansBlock.match(new RegExp(`\\["${tier}", (?:null|"[^"]*"), "([^"]*)"`)) || [])[1];
    if (audience !== C.compareData.audience[side][tier]) { fail++; console.log(`DRIFT ${side} ${tier} audience`, audience); }
  });
}
{ const src = readFileSync(new URL('./gulfproclean-shared.jsx', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf('const PRICING_RANGE_PROPERTIES = '), src.indexOf('const PRICING_RANGE_TIERS'));
  const pageProps = Function('return ' + block.replace('const PRICING_RANGE_PROPERTIES = ', '').trim().replace(/;$/, ''))();
  if (JSON.stringify(pageProps) !== JSON.stringify(C.compareData.rangeProperties)) { fail++; console.log('DRIFT range properties'); } }

// With the pricing engine loaded, the chat's ranges equal the pages' ranges.
await import('./pricing-model.js');
const P = globalThis.GPC_PRICING;
for (const side of ['residential', 'commercial']) {
  const r = C.reply(side === 'commercial' ? 'compare business plans' : 'compare home plans', { side: null, misses: 0 });
  const text = flat(r.bubbles);
  for (const tier of ['Essential', 'Preferred', 'Premium']) {
    const props = C.compareData.rangeProperties[side];
    const a = P.quote(side, props.small, tier).price, b = P.quote(side, props.large, tier).price;
    const fmt = (n) => '$' + Math.round(n).toLocaleString('en-US');
    const want = `${tier}: `;
    const line = text.split(' | ').find(l => l.startsWith(want)) || '';
    if (!line.includes(fmt(Math.min(a, b)) + '–' + fmt(Math.max(a, b)))) { fail++; console.log(`FAIL ${side} ${tier} range`, line); }
  }
  if (!/not a final price/.test(text)) { fail++; console.log('FAIL compare missing "not a final price"'); }
}
{ const r = C.reply('monthly vs one-time?', { side: null, misses: 0 });
  const t = flat(r.bubbles);
  for (const d of ['5% biweekly', '7% monthly', '10% on a 6-month plan', '15% on a 12-month plan']) if (!t.includes(d)) { fail++; console.log('FAIL discount ladder', d); } }

// Discount wording matches the pricing: new customers get 50% off the first
// visit on Biweekly or Monthly plans only; no 10% first-time or first-month
// offer is left anywhere; nothing promises a discount "on any plan".
for (const side of ['commercial', 'residential', null])
for (const q of ['any discounts?', 'how much do you charge?', 'monthly vs one-time?', 'first time customer deal', 'promo code']) {
  const t = flat(C.reply(q, { side, misses: 0 }).bubbles);
  if (/on any plan/i.test(t)) { fail++; console.log(`FAIL ${side} "${q}" still says a discount on any plan`); }
  if (/10% off (the|your) first/i.test(t) || /first month/i.test(t)) { fail++; console.log(`FAIL ${side} "${q}" still offers the old 10%`); }
  if (/50%/.test(t) && !/first visit/.test(t)) { fail++; console.log(`FAIL ${side} "${q}" 50% without "first visit"`); }
  if (Date.now() >= Date.parse('2026-12-08T06:00:00Z') && /50%/.test(t)) { fail++; console.log(`FAIL ${side} "${q}" mentions 50% after the offer ended`); }
}
for (const side of ['commercial', 'residential', null]) {
  const t = flat(C.reply('any discounts?', { side, misses: 0 }).bubbles);
  // The offer runs through Dec 7 2026 (11:59 PM Central); after that the
  // assistant says it ended and no longer quotes 50%.
  if (Date.now() < Date.parse('2026-12-08T06:00:00Z')) {
    if (!/50% off their first visit/.test(t) || !/biweekly or monthly plan by December 7/.test(t) || !/one-time cleans/.test(t)) { fail++; console.log(`FAIL ${side} discount answer`, t); }
  } else if (/50%/.test(t) || !/ended December 7/.test(t)) { fail++; console.log(`FAIL ${side} discount answer after the offer ended`, t); }
}

// Over 5,000 sq ft gets special pricing, and the chat says so to businesses.
{ const t = flat(C.reply('how much do you charge?', { side: 'commercial', misses: 0 }).bubbles);
  if (!/over 5,000 sq ft get special pricing/.test(t)) { fail++; console.log('FAIL commercial price answer misses special pricing', t); } }
if (C.compareData.rangeProperties.commercial.large.sqft > 5000) { fail++; console.log('FAIL chat range uses a site over 5,000 sq ft'); }

// With the pricing engine loaded (as on the site), the chat gives the same
// over-5,000 sq ft starting rate the commercial tier page shows.
{ const before = globalThis.GPC_PRICING;
  await import('./pricing-model.js');
  const P = globalThis.GPC_PRICING;
  const want = '$' + P.COMMERCIAL_LARGE_SITE_RATES['Standard office'].weekly.toFixed(3).replace(/0$/, '');
  const t = flat(C.reply('how much do you charge?', { side: 'commercial', misses: 0 }).bubbles);
  if (!t.includes('starting at ' + want + ' a sq ft per visit for a weekly office')) { fail++; console.log('FAIL chat large-site starting rate', t); }
  if (P.commercialLargeSiteStart({ type: 'Standard office', sqft: 6000, visitsPerWeek: 1, tier: 'Essential' }).perVisit !== 720) { fail++; console.log('FAIL large-site start 6,000 sq ft office'); }
  if (P.commercialLargeSiteRate('Standard office', 12000, 1) !== 0.11 || P.commercialLargeSiteRate('Medical', 12000, 1) !== 0.17 || P.commercialLargeSiteRate('Restaurant', 8000, 4) !== 0.045) { fail++; console.log('FAIL large-site rate bands'); }
  globalThis.GPC_PRICING = before; }

// Comparisons answer only when asked: no chip anywhere offers them.
{ const offered = new Set([...C.reply('hi', { side: null, misses: 0 }).chips || []]);
  for (const t of C.topics) for (const c of t.chips || []) offered.add(c);
  for (const c of offered) if (/compar/i.test(c)) { fail++; console.log('FAIL a chip offers comparisons:', c); }
  if (Object.keys(C.chips).some(k => /compar/i.test(k))) { fail++; console.log('FAIL compare chip still mapped'); } }

// Service area: every coastal town from Pensacola to Panama City Beach, plus 30A.
for (const [q, place] of [['do you clean in Seaside?', 'Seaside'], ['do you service 30A', '30A'], ['Pensacola Beach', 'Pensacola Beach'],
    ['rosemary beach house cleaning', 'Rosemary Beach'], ['panama city beach', 'Panama City Beach'], ['Panama City', 'Panama City'],
    ['do you clean in Watercolor', 'Watercolor'], ['Navarre Beach condo', 'Navarre Beach']]) {
  const r = C.reply(q, { side: null, misses: 0 }); const t = flat(r.bubbles);
  if (r.topic !== 'area' || !t.includes(place) || !/Yes, /.test(t)) { fail++; console.log('FAIL served place', q, '->', r.topic, t); } }
{ const t = flat(C.reply('Do you service Crestview', { side: null, misses: 0 }).bubbles);
  if (!/isn\u2019t on the list|isn’t on the list/.test(t)) { fail++; console.log('FAIL Crestview should be ask-the-team', t); } }
{ const t = flat(C.reply('what areas do you serve', { side: null, misses: 0 }).bubbles);
  for (const w of ['30A', 'Seaside', 'Pensacola Beach', 'Perdido Key', 'Okaloosa Island', 'Inlet Beach', 'See every area we serve'])
    if (!t.includes(w)) { fail++; console.log('FAIL area answer missing', w); } }
if (C.pages.areas?.href !== '/service-areas.html') { fail++; console.log('FAIL areas link'); }

console.log(fail ? `${fail} failure(s)` : `all ${CASES.length} questions routed correctly, plan comparisons match the site`);
process.exit(fail ? 1 : 0);
