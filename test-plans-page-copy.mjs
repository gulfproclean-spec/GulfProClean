// Checks the public copy added Dec 5 2026 against the pricing engine, so the
// pages cannot state something the calculator would not charge:
//   - no placeholder (made-up) testimonial can render on a public page;
//   - the vacation rental turnover starting prices on the plans page are real
//     engine prices, at or above their cost floor and never above a full
//     clean of the same home;
//   - "How plan prices work" matches the engine: a plan visit costs less than
//     a one-time clean on every schedule, more frequent visits cost less, and
//     the worked example gets its plan discount in full.
//   - no page calls a plan "most popular" or "most chosen" while there are no
//     bookings to back that up.
//   - plan cards name a checklist and a price per service, never a number of
//     cleanings, and their buttons pre-select the checklist alone.
//
//   node test-plans-page-copy.mjs
import { readFileSync } from 'node:fs';
import './pricing-model.js';

const P = globalThis.GPC_PRICING;
const shared = readFileSync(new URL('./gulfproclean-shared.jsx', import.meta.url), 'utf8');
const res = readFileSync(new URL('./residential-sections.jsx', import.meta.url), 'utf8');

let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL', msg); } };

// 1. Testimonials. The guard is plain JavaScript, so it is read from the page
//    script and run as written.
const guard = /function isRealQuote\(text, caption\) \{[\s\S]*?\n\}/.exec(shared);
ok(!!guard, 'isRealQuote not found in gulfproclean-shared.jsx');
if (guard) {
  const isRealQuote = new Function(guard[0] + '\nreturn isRealQuote;')();
  ok(isRealQuote('They show up on time.', '— Dana R., office manager') === true, 'a real quote was hidden');
  ok(isRealQuote('Great crew.', '— placeholder quote, swap for a real client') === false, 'a placeholder quote would render');
  ok(isRealQuote('Great crew.', 'Swap for a real client') === false, 'a "swap for a real client" caption would render');
  ok(isRealQuote('', '— Dana R.') === false, 'an empty quote would render');
  ok(isRealQuote('   ', '— Dana R.') === false, 'a blank quote would render');
  ok(isRealQuote(undefined, undefined) === false, 'a missing quote would render');
}
ok(/function Quote\(\{ navy, text, caption \}\) \{\s*if \(!isRealQuote\(text, caption\)\) return null;/.test(shared), 'Quote does not check isRealQuote first');
ok(!/placeholder quote/i.test(shared), 'placeholder testimonial text is still in the default copy');
for (const page of ['commercial.html', 'commercial-quote.html']) {
  const html = readFileSync(new URL('./' + page, import.meta.url), 'utf8');
  ok(!/content\.quote\.text\}/.test(html.replace(/content\.quote && content\.quote\.text\}/g, '')), page + ' reads content.quote.text without checking content.quote');
}

// 2. Turnover starting prices. The examples are a plain array literal.
const ex = /const RES_TURNOVER_EXAMPLES = (\[[\s\S]*?\n\]);/.exec(res);
ok(!!ex, 'RES_TURNOVER_EXAMPLES not found in residential-sections.jsx');
const examples = ex ? new Function('return ' + ex[1])() : [];
ok(examples.length >= 3, 'expected at least three turnover examples');
let last = 0;
for (const [label, property] of examples) {
  const t = P.quote('residential', { ...property, propertyUse: 'Vacation rental turnover' }, 'Essential');
  const home = P.quote('residential', property, 'Essential');
  ok(t.turnover === true, label + ': not priced as a turnover');
  ok(t.price >= P.COST_MODEL.minimumVisit, label + ': under the minimum visit');
  ok(t.price + 2.5 >= t.costFloor, label + `: $${t.price} is under its cost floor $${t.costFloor}`);
  ok(t.price <= home.price, label + `: turnover $${t.price} is above a full clean $${home.price}`);
  ok(t.price > last, label + ': examples should rise with the size of the rental');
  last = t.price;
}

// 3. "How plan prices work".
const f = [1, 0.5, 0.25].map(v => P.planVisitFactors(v).price);
ok(f.every(x => x > 0 && x < 1), 'a plan visit should cost less than a one-time clean on every schedule');
ok(f[0] <= f[1] && f[1] <= f[2], 'more frequent visits should not cost more per visit');
const ladder = [0.5, 1, 6, 12].map(m => P.monthlyDiscountFor(m));
ok(ladder.every((d, i) => d > 0 && (i === 0 || d >= ladder[i - 1])), 'plan discounts should rise from every-2-weeks billing to a 12-month term');
const homeEx = /const RES_EXAMPLE_HOME = (\{[^}]*\});/.exec(res);
ok(!!homeEx, 'RES_EXAMPLE_HOME not found in residential-sections.jsx');
if (homeEx) {
  const home = new Function('return ' + homeEx[1])();
  const oneTime = P.quote('residential', home, 'Essential');
  const plan = P.quote('residential', { ...home, visitsPerWeek: 0.5 }, 'Essential');
  const perVisit = P.recurringPerVisit(plan, 'Monthly', 0.5);
  ok(perVisit < oneTime.price, 'example: the plan visit is not cheaper than the one-time clean');
  ok(perVisit >= plan.recurringCostFloor, 'example: the plan visit is under its cost floor');
  ok(Math.abs(P.appliedDiscountPct(plan, 'Monthly', 0.5) - P.monthlyDiscountFor(0.5)) < 1e-9, 'example: the every-2-weeks discount is not applied in full');
  // The copy says "about 25% less every 2 weeks" before the plan discount.
  const share = plan.planPrice / oneTime.price;
  ok(Math.abs(share - P.planVisitFactors(0.5).price) <= 0.02, `example: plan price is ${(share * 100).toFixed(1)}% of one-time, copy says about ${P.planVisitFactors(0.5).price * 100}%`);
}

// 4. Popularity claims. Until bookings back them up, no page may say a plan
//    or checklist is the "most popular" or "most chosen".
const com = readFileSync(new URL('./commercial-sections.jsx', import.meta.url), 'utf8');
for (const [name, src] of [['gulfproclean-shared.jsx', shared], ['residential-sections.jsx', res], ['commercial-sections.jsx', com]]) {
  ok(!/most[ -](popular|chosen|booked)/i.test(src), name + ' makes a popularity claim with no bookings behind it');
}

// 5. Plan cards name a checklist, not a number of cleanings (owner's decision
//    Dec 5 2026), and their buttons pre-select the checklist alone.
for (const [name, src] of [['residential-sections.jsx', res], ['commercial-sections.jsx', com]]) {
  ok(!/\d+ cleanings? (\/|per) (month|week)/i.test(src), name + ' states a number of cleanings on a plan card');
  ok(!/ cadence"/.test(src), name + ' still has a "cadence" label on a plan card');
}
const linkFn = /function quoteLinkFor\(side, \{ tier, frequency \}\) \{[\s\S]*?\n\}/.exec(shared);
ok(!!linkFn, 'quoteLinkFor not found in gulfproclean-shared.jsx');
if (linkFn) {
  const quoteLinkFor = new Function(linkFn[0] + '\nreturn quoteLinkFor;')();
  ok(quoteLinkFor('residential', { tier: 'Preferred' }) === 'residential-quote.html?tier=Preferred', 'a plan card link should carry the checklist alone');
  ok(quoteLinkFor('commercial', { tier: 'Premium', frequency: '3 visits weekly' }) === 'commercial-quote.html?tier=Premium&frequency=3+visits+weekly', 'a link with a frequency should still carry it');
}
ok(/return tier \? \{ tier, frequency: frequency \|\| "" \} : null;/.test(shared), 'usePlanPreset should accept a link with a checklist and no frequency');
// The commercial cards' "per service" price is the weekly plan visit: more
// visits a week must never cost more per visit than the figure shown.
const starter = /const COM_STARTER_PROPERTY = (\{[^}]*\});/.exec(com);
ok(!!starter, 'COM_STARTER_PROPERTY not found in commercial-sections.jsx');
if (starter) {
  const site = new Function('return ' + starter[1])();
  for (const tier of ['Essential', 'Preferred', 'Premium']) {
    const at = (v) => P.recurringPerVisit(P.quote('commercial', { ...site, visitsPerWeek: v }, tier), 'Monthly', 1);
    const shown = at(1);
    ok(shown > 0, tier + ': no per-service price');
    for (const v of [2, 3, 4, 5, 6, 7]) ok(at(v) <= shown + 0.005, `${tier}: ${v} visits a week costs $${at(v).toFixed(2)} a visit, above the $${shown.toFixed(2)} shown`);
  }
}

console.log(fails ? `${fails} of ${checks} checks failed` : `plans page copy: all ${checks} checks passed`);
process.exit(fails ? 1 : 0);
