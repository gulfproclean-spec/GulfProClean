// The booking summary itemises two discounts (billing plan, new-customer
// offer) instead of showing one merged number:
//
//   - the billing-plan discount, baked into draft.afterBooking, on every
//     visit the booking pays for;
//   - the new-customer offer: 50% off the FIRST VISIT's plan price only, for
//     a first-time customer on a no-contract Biweekly (months 0.5) or Monthly
//     (months 1) plan. Never on One-time, 6- or 12-month plans, or add-ons.
//
//   node test-booking-totals.mjs
//
// computeTotals is extracted from book.html itself rather than copied, so
// this tests the code that actually ships. functions/_lib/pricing.js applies
// the identical formula server-side (see test-first-time-additive-parity.mjs).
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./book.html', import.meta.url), 'utf8');
const m = html.match(/function computeTotals\(\) \{[\s\S]*?\n\}/);
if (!m) { console.error('FAILED: could not find computeTotals in book.html'); process.exit(1); }

let state, draft;
const computeTotals = new Function('state', 'draft', `${m[0]}; return computeTotals();`)
  .bind(null);

const round2 = n => Math.round(n * 100) / 100;
const near = (a, b) => Math.abs(a - b) < 0.005;

let checks = 0, failures = [];

const PLANS = [
  { label: 'One-time',               booking: 'One-time', months: 1,   standard: 300, after: 300 },
  { label: 'Biweekly',               booking: 'Monthly',  months: 0.5, standard: 300, after: 285 },   // 5%
  { label: 'Monthly',                booking: 'Monthly',  months: 1,   standard: 300, after: 279 },   // 7%
  { label: '6-Month Subscription',   booking: 'Monthly',  months: 6,   standard: 300, after: 270 },   // 10%
  { label: '12-Month Subscription',  booking: 'Monthly',  months: 12,  standard: 300, after: 255 },   // 15%
  { label: 'Biweekly',               booking: 'Monthly',  months: 0.5, standard: 425, after: 403.75 },
  { label: 'Monthly',                booking: 'Monthly',  months: 1,   standard: 265, after: 246.45 },
  { label: '12-Month Subscription',  booking: 'Monthly',  months: 12,  standard: 815, after: 692.75 },
  // Cost-floor case: the engine clamped the plan price above the nominal %.
  { label: '12-Month Subscription',  booking: 'Monthly',  months: 12,  standard: 300, after: 273 },
];

for (const plan of PLANS)
for (const visits of [1, 2, 4, 8, 24])
for (const isFirstTime of [true, false])
for (const addons of [0, 150])
for (const taxRate of [0, 0.06]) {
  state = { isFirstTime, extraAddons: [], now: Date.parse('2026-12-01T18:00:00Z') }; // while the offer runs
  draft = {
    booking: plan.booking, months: plan.months,
    standardPrice: plan.standard, afterBooking: plan.after,
    visitsCount: visits, addonsTotalAmount: addons,
    allAddonPricing: {}, taxRate, bookingLabel: plan.label,
  };
  const t = computeTotals(state, draft);
  const where = `${plan.label} $${plan.standard}->$${plan.after} x${visits} ft=${isFirstTime} addons=${addons} tax=${taxRate}`;
  const offer = isFirstTime && plan.booking === 'Monthly' && (plan.months === 0.5 || plan.months === 1);
  const expectedOff = offer ? round2(plan.after * 0.5) : 0;

  // 1. The new-customer offer: half the first visit's plan price, only on a
  //    Biweekly or Monthly plan, only for a first-time customer.
  checks++;
  if (!near(t.firstVisitDiscount, expectedOff)) failures.push(`${where}: first visit off $${t.firstVisitDiscount}, expected $${expectedOff}`);

  // 2. Every visit is the plan price; the offer is not spread over visits.
  checks++;
  if (!near(t.perVisit, plan.after)) failures.push(`${where}: perVisit $${t.perVisit.toFixed(2)}, expected $${plan.after}`);

  // 3. Final total: visits at the plan price, add-ons, less the offer, with tax.
  checks++;
  const expectedFinal = (plan.after * visits + addons - expectedOff) * (1 + taxRate);
  if (!near(t.finalTotal, expectedFinal)) failures.push(`${where}: finalTotal $${t.finalTotal.toFixed(2)}, expected $${expectedFinal.toFixed(2)}`);

  // 4. The rows add up: plan discount + offer = total discounts shown.
  checks++;
  if (!near(t.planDiscount + t.firstVisitDiscount, t.discount)) failures.push(`${where}: rows don't add to total discount`);

  // 5. The percentage shown next to the plan row must match its dollars.
  checks++;
  const impliedPlanDollars = plan.standard * t.planDiscountPct * visits;
  if (!near(impliedPlanDollars, t.planDiscount)) failures.push(`${where}: plan pct implies $${impliedPlanDollars.toFixed(2)}, row shows $${t.planDiscount.toFixed(2)}`);

  // 6. A One-time booking has no plan discount and no offer.
  if (plan.label === 'One-time') {
    checks++;
    if (t.planDiscount !== 0 || t.firstVisitDiscount !== 0) failures.push(`${where}: One-time showed a discount`);
  }

  // 7. Printed rows stay within a cent of the printed subtotal.
  checks++;
  const printedDrift = Math.abs(
    (round2(t.grossTotal + addons) - round2(t.planDiscount) - round2(t.firstVisitDiscount)) - round2(t.subtotal));
  if (printedDrift > 0.01) failures.push(`${where}: printed rows drift $${printedDrift.toFixed(4)}`);

  // 8. Neither discount ever touches add-ons.
  checks++;
  if (!near(t.subtotal - addons, t.perVisit * visits - expectedOff)) failures.push(`${where}: add-ons were discounted`);
}

console.log(`${checks} checks`);
// The new-customer offer ends Dec 7 2026, 11:59 PM Central: none after that.
for (const now of [Date.parse('2026-12-08T06:00:00Z'), Date.parse('2027-01-15T12:00:00Z')]) {
  state = { isFirstTime: true, extraAddons: [], now };
  draft = { booking: 'Monthly', months: 1, standardPrice: 200, afterBooking: 186, visitsCount: 4,
    addonsTotalAmount: 0, allAddonPricing: {}, taxRate: 0.06, bookingLabel: 'Monthly' };
  const t = computeTotals(state, draft);
  if (t.firstVisitDiscount !== 0 || t.firstVisitEligible || t.offerOpen) failures.push(`offer still applied at ${new Date(now).toISOString()}`);
}

if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  failures.slice(0, 20).forEach(f => console.error('  ' + f));
  process.exit(1);
}
console.log('PASS — plan discount and new-customer first-visit offer check out');
