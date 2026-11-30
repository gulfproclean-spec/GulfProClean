// Stripe subscription billing charges what the booking was priced at:
// visits, add-ons and sales tax.
//   node test-subscription-billing.mjs
import './pricing-model.js';
import { computeBookingPricing, taxRateFor } from './functions/_lib/pricing.js';
import { subscriptionBilling } from './functions/_lib/subscription-billing.js';
const M = globalThis.GPC_PRICING;

let checks = 0;
const failures = [];
const ok = (cond, msg) => { checks++; if (!cond) failures.push(msg); };

// What functions/api/bookings.js stores for a priced booking.
const bookingRow = (page, input, p) => ({
  page, booking_type: input.booking, months: input.booking === 'Monthly' ? input.months : 1, frequency: input.frequency,
  visits_count: p.visitsCount, per_visit_price: p.perVisit, final_total: p.finalTotal,
  after_frequency_price: p.standardPrice, is_first_time: p.isFirstTimeForTest,
  addons: JSON.stringify(p.resolvedAddons), extra_addons: p.resolvedExtraAddons,
  // functions/api/bookings.js stores the commercial first-month 10% here.
  pricing_input: page === 'commercial' ? { first_month_discount: p.firstMonthDiscount } : {},
});
let eligibleCount = 0, gotCount = 0;
const DURING = new Date('2026-12-15T18:00:00Z');
const AFTER = new Date('2027-02-01T06:00:00Z');

const commercialBase = { sqft: 5000, restrooms: 3, breakRooms: 1, offices: 8, entrances: 1, areas: 1,
  occupancy: 'Moderate', hardFloorPct: '26–50%', afterHours: Object.keys(M.COM_FACTORS.afterHours)[0] };

for (const propertyType of Object.keys(M.COM_FACTORS.propertyType))
for (const tier of ['Essential', 'Preferred', 'Premium'])
for (const months of M.COMMERCIAL_VALID_MONTHS)
for (const vpw of [1, 2, 3, 5, 7])
for (const isFirstTime of [false, true])
for (const now of [DURING, AFTER])
for (const addonMode of ['none', 'every', 'once', 'mixed']) {
  const offered = M.commercialAddonsFor(propertyType);
  const input = { ...commercialBase, propertyType };
  const frequency = `${vpw} visit${vpw > 1 ? 's' : ''} weekly`;
  const visits = M.scheduledVisits(months, vpw);
  const addons = addonMode === 'none' ? []
    : addonMode === 'every' ? [{ name: offered[0], occurrences: visits }]
    : addonMode === 'once' ? [{ name: offered[0], occurrences: 1 }]
    : [{ name: offered[0], occurrences: visits }, { name: offered[1], occurrences: 1 }];
  const extraAddons = addonMode === 'mixed' ? [{ name: offered[2] }] : [];
  const req = { page: 'commercial', tier, booking: 'Monthly', months, frequency, ...input, addons, extraAddons };
  const p = await computeBookingPricing(null, req, isFirstTime, { now });
  p.isFirstTimeForTest = isFirstTime;
  const b = subscriptionBilling(bookingRow('commercial', req, p), 'test');
  const where = `${propertyType} ${tier} ${months}mo ${vpw}x ${addonMode} first=${isFirstTime} ${now === DURING ? 'intro' : 'after'}`;
  ok(b, `${where}: not billable`);
  if (!b) continue;
  const term = months >= 6;
  // A no-contract plan's booking is one cycle: the first bill is the quote.
  // A 6- or 12-month term's monthly bills add up to the quote.
  if (!term) ok(Math.abs(b.firstInvoiceCents - Math.round(p.finalTotal * 100)) <= 2, `${where}: first bill ${b.firstInvoiceCents} != quote ${Math.round(p.finalTotal * 100)}`);
  else ok(Math.abs(b.bookingCents - Math.round(p.finalTotal * 100)) <= months * 2 && b.cycles === months, `${where}: term bills ${b.bookingCents} != quote ${Math.round(p.finalTotal * 100)}`);
  if (term) ok(p.visitsCount === vpw * (months === 12 ? 52 : 26), `${where}: term covers ${p.visitsCount} visits`);
  // Tax is charged at 6% on everything else on the bill.
  const isTax = l => l.price_data.product_data.name.startsWith('Florida sales tax');
  const taxCents = b.lineItems.filter(isTax).reduce((s, l) => s + l.price_data.unit_amount, 0);
  const taxable = b.lineItems.filter(l => !isTax(l)).reduce((s, l) => s + l.price_data.unit_amount, 0);
  ok(taxCents > 0 && Math.abs(taxCents - taxable * 0.06) <= 2, `${where}: tax ${taxCents} on ${taxable}`);
  // Monthly bills 52 weeks a year; every 2 weeks bills 2 weeks.
  ok(Math.abs(b.visitsPerCycle - (months === 0.5 ? vpw * 2 : vpw * 52 / 12)) < 1e-9, `${where}: ${b.visitsPerCycle} visits a bill`);
  // No-contract plan: first-time 10% comes off the first bill only, and
  // renewals bill the plan price. A term keeps it on every bill, as quoted.
  // Commercial: every bill charges the plan price, and the one 10% (intro or
  // first-time, never both) comes off the first month only, on every plan.
  const planCycleCents = Math.round(p.planPerVisit * b.visitsPerCycle * 100);
  const visitLine = b.lineItems[0].price_data.unit_amount;
  ok(Math.abs(visitLine - planCycleCents) <= 1, `${where}: renewal visits ${visitLine} != plan price ${planCycleCents}`);
  ok(Math.abs(p.perVisit - p.planPerVisit) < 1e-9, `${where}: per-visit price carries more than the plan discount`);
  const eligible = now === DURING || isFirstTime;
  // Eligible bookings get it unless the plan price already sits at the cost
  // floor (it never takes a visit below cost).
  if (eligible) { eligibleCount++; if (p.firstMonthDiscount > 0) gotCount++; }
  ok(eligible ? p.firstMonthDiscount >= 0 : p.firstMonthDiscount === 0, `${where}: first-month discount ${p.firstMonthDiscount}`);
  ok(Math.abs(b.firstTimeCreditCents - Math.round(Math.round(p.firstMonthDiscount * 100) * 1.06)) <= 1, `${where}: first-bill credit ${b.firstTimeCreditCents} != first month ${p.firstMonthDiscount}`);
  ok(b.firstMonthModel, `${where}: not billed on the first-month model`);
  // The first month's 10% is at most 10% of one month's visits at the regular price.
  ok(p.firstMonthDiscount <= p.standardPrice * 0.10 * b.visitsPerCycle + 0.01, `${where}: first month ${p.firstMonthDiscount} over 10% of a month`);
  // Every-visit add-ons recur; one-time ones don't.
  const recurringNames = b.lineItems.filter(l => l.price_data.recurring).map(l => l.price_data.product_data.name);
  if (addonMode === 'every' || addonMode === 'mixed') ok(recurringNames.some(n => n.startsWith(offered[0])), `${where}: every-visit add-on not recurring`);
  if (addonMode === 'once') ok(!recurringNames.some(n => n.startsWith(offered[0])), `${where}: one-time add-on recurs`);
  if (addonMode === 'mixed') ok(!recurringNames.some(n => n.startsWith(offered[1]) || n.startsWith(offered[2])), `${where}: one-time add-on recurs`);
  // One billing interval across all recurring items, and nothing free or negative.
  const intervals = new Set(b.lineItems.filter(l => l.price_data.recurring).map(l => `${l.price_data.recurring.interval}/${l.price_data.recurring.interval_count}`));
  ok(intervals.size === 1, `${where}: mixed intervals`);
  ok(b.lineItems.every(l => Number.isInteger(l.price_data.unit_amount) && l.price_data.unit_amount > 0), `${where}: bad amount`);
  ok(months === 0.5 ? intervals.has('week/2') : intervals.has('month/1'), `${where}: wrong interval`);
}

// Residential: no tax; a 6- or 12-month plan's monthly bills add up to the
// quote, and every plan bills on 52 weeks a year.
const home = { sqft: 1800, bedrooms: 3, fullBaths: 2, halfBaths: 1, kitchens: 1, livingAreas: 2, levels: Object.keys(M.RES_FACTORS.levels)[0],
  pets: Object.keys(M.RES_FACTORS.pets)[0], condition: Object.keys(M.RES_FACTORS.condition)[0],
  lastCleaned: Object.keys(M.RES_FACTORS.lastCleaned)[0], occupancy: Object.keys(M.RES_FACTORS.occupancy)[0] };
const fakeSql = async () => [{ max_sqft: 5000, essential: 1, preferred: 1, premium: 1 }];
for (const months of M.VALID_MONTHS) for (const vpw of [1, 2, 3])
for (const addonMode of ['none', 'every', 'once', 'mixed']) {
  const freq = `${vpw} visit${vpw > 1 ? 's' : ''} weekly`;
  const visits = M.scheduledVisits(months, vpw);
  const addons = addonMode === 'none' ? []
    : addonMode === 'every' ? [{ name: 'Inside oven', occurrences: visits }]
    : addonMode === 'once' ? [{ name: 'Inside oven', occurrences: 1 }]
    : [{ name: 'Inside oven', occurrences: visits }, { name: 'Inside refrigerator', occurrences: 1 }];
  const req = { page: 'residential', tier: 'Essential', booking: 'Monthly', months, frequency: freq, ...home, addons, extraAddons: [] };
  for (const isFirstTime of [false, true]) {
  const p = await computeBookingPricing(fakeSql, req, isFirstTime);
  p.isFirstTimeForTest = isFirstTime;
  const b = subscriptionBilling(bookingRow('residential', req, p), 'test');
  const where = `residential ${months}mo ${freq} ${addonMode} ft=${isFirstTime}`;
  ok(b && b.taxRate === 0 && !b.lineItems.some(l => l.price_data.product_data.name.startsWith('Florida sales tax')), `${where}: taxed`);
  ok(b && !b.legacyCycle, `${where}: billed on the old 4-week cycle`);
  ok(b && Math.abs(b.bookingCents - Math.round(p.finalTotal * 100)) <= Math.max(2, months * 2), `${where}: plan bills ${b && b.bookingCents} != quote ${Math.round(p.finalTotal * 100)}`);
  // Monthly bills cover 52/12 weeks; every 2 weeks bills 2 weeks.
  ok(b && Math.abs(b.visitsPerCycle - (months === 0.5 ? vpw * 2 : vpw * 52 / 12)) < 1e-9, `${where}: ${b && b.visitsPerCycle} visits a bill`);
  // A 6- or 12-month plan schedules and pays for 26 or 52 weeks of visits.
  if (months >= 6) ok(p.visitsCount === vpw * (months === 12 ? 52 : 26) && Math.abs(p.billedVisits - p.visitsCount) < 1e-9, `${where}: term covers ${p.visitsCount} visits`);
  if (addonMode === 'every' || addonMode === 'mixed') ok(b.lineItems.some(l => l.price_data.recurring && l.price_data.product_data.name.startsWith('Inside oven')), `${where}: every-visit add-on not recurring`);
  // A 6- or 12-month plan keeps its first-time 10% for the whole term, as quoted.
  if (months >= 6) ok(b.firstTimeCreditCents === 0, `${where}: term plan got a one-bill credit`);
  else ok(isFirstTime ? b.firstTimeCreditCents > 0 : b.firstTimeCreditCents === 0, `${where}: credit ${b.firstTimeCreditCents}`);
  }
}

// A booking priced before plans moved to 52 weeks (4 weeks a month) still
// bills exactly what its quote showed.
for (const page of ['residential', 'commercial']) for (const months of page === 'commercial' ? M.COMMERCIAL_VALID_MONTHS : M.VALID_MONTHS) {
  const vpw = 2, perVisit = 150, standard = 165;
  const visits = vpw * months * 4;
  const taxRate = taxRateFor(page);
  const old = { page, booking_type: 'Monthly', months, frequency: '2 visits weekly', visits_count: visits,
    per_visit_price: perVisit, after_frequency_price: standard, is_first_time: false, addons: '[]', extra_addons: [],
    final_total: perVisit * (months === 0.5 || months === 1 ? (months === 0.5 ? vpw * 2 : vpw * 4) : visits) * (1 + taxRate) };
  const b = subscriptionBilling(old, 'test');
  const where = `legacy ${page} ${months}mo`;
  ok(b && Math.abs(b.bookingCents - Math.round(old.final_total * 100)) <= Math.max(2, months * 2), `${where}: bills ${b && b.bookingCents} != old quote ${Math.round(old.final_total * 100)}`);
  if (months !== 0.5) ok(b && b.legacyCycle, `${where}: not billed on its old cycle`);
}

ok(gotCount > eligibleCount * 0.6, `only ${gotCount} of ${eligibleCount} eligible commercial bookings got the first-month 10%`);
console.log(`first-month 10%: ${gotCount} of ${eligibleCount} eligible commercial bookings (the rest sit at the cost floor)`);
ok(taxRateFor('commercial') === 0.06 && taxRateFor('residential') === 0, 'tax rates');

console.log(`${checks} checks`);
if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  failures.slice(0, 25).forEach(x => console.error('  ' + x));
  process.exit(1);
}
console.log('PASS — subscriptions bill the quoted visits, add-ons and sales tax');
