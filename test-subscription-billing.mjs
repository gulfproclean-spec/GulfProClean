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
  page, booking_type: input.booking, months: input.booking === 'Monthly' ? input.months : 1,
  visits_count: p.visitsCount, per_visit_price: p.perVisit, final_total: p.finalTotal,
  after_frequency_price: p.standardPrice, is_first_time: p.isFirstTimeForTest,
  addons: JSON.stringify(p.resolvedAddons), extra_addons: p.resolvedExtraAddons,
});

const commercialBase = { sqft: 5000, restrooms: 3, breakRooms: 1, offices: 8, entrances: 1, areas: 1,
  occupancy: 'Moderate', hardFloorPct: '26–50%', afterHours: Object.keys(M.COM_FACTORS.afterHours)[0] };

for (const propertyType of Object.keys(M.COM_FACTORS.propertyType))
for (const tier of ['Essential', 'Preferred', 'Premium'])
for (const months of M.COMMERCIAL_VALID_MONTHS)
for (const vpw of [1, 2, 3, 5, 7])
for (const isFirstTime of [false, true])
for (const addonMode of ['none', 'every', 'once', 'mixed']) {
  const offered = M.commercialAddonsFor(propertyType);
  const input = { ...commercialBase, propertyType };
  const frequency = `${vpw} visit${vpw > 1 ? 's' : ''} weekly`;
  const visits = vpw * months * 4;
  const addons = addonMode === 'none' ? []
    : addonMode === 'every' ? [{ name: offered[0], occurrences: visits }]
    : addonMode === 'once' ? [{ name: offered[0], occurrences: 1 }]
    : [{ name: offered[0], occurrences: visits }, { name: offered[1], occurrences: 1 }];
  const extraAddons = addonMode === 'mixed' ? [{ name: offered[2] }] : [];
  const req = { page: 'commercial', tier, booking: 'Monthly', months, frequency, ...input, addons, extraAddons };
  const p = await computeBookingPricing(null, req, isFirstTime);
  p.isFirstTimeForTest = isFirstTime;
  const b = subscriptionBilling(bookingRow('commercial', req, p), 'test');
  const where = `${propertyType} ${tier} ${months}mo ${vpw}x ${addonMode} first=${isFirstTime}`;
  ok(b, `${where}: not billable`);
  if (!b) continue;
  // A no-contract plan's booking is one cycle: the first bill is the quote.
  ok(Math.abs(b.firstInvoiceCents - Math.round(p.finalTotal * 100)) <= 2, `${where}: first bill ${b.firstInvoiceCents} != quote ${Math.round(p.finalTotal * 100)}`);
  // Tax is charged at 6% on everything else on the bill.
  const isTax = l => l.price_data.product_data.name.startsWith('Florida sales tax');
  const taxCents = b.lineItems.filter(isTax).reduce((s, l) => s + l.price_data.unit_amount, 0);
  const taxable = b.lineItems.filter(l => !isTax(l)).reduce((s, l) => s + l.price_data.unit_amount, 0);
  ok(taxCents > 0 && Math.abs(taxCents - taxable * 0.06) <= 2, `${where}: tax ${taxCents} on ${taxable}`);
  // Monthly bills 52 weeks a year; every 2 weeks bills 2 weeks.
  ok(Math.abs(b.visitsPerCycle - (months === 1 ? vpw * 52 / 12 : vpw * 2)) < 1e-9, `${where}: ${b.visitsPerCycle} visits a bill`);
  // First-time 10% comes off the first bill only: renewals bill the plan price.
  const planCycleCents = Math.round(p.planPerVisit * b.visitsPerCycle * 100);
  const visitLine = b.lineItems[0].price_data.unit_amount;
  ok(Math.abs(visitLine - planCycleCents) <= 1, `${where}: renewal visits ${visitLine} != plan price ${planCycleCents}`);
  ok(isFirstTime ? b.firstTimeCreditCents > 0 : b.firstTimeCreditCents === 0, `${where}: first-time credit ${b.firstTimeCreditCents}`);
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

// Residential: no tax; a 6- or 12-month plan's cycles add up to the quote.
const home = { sqft: 1800, bedrooms: 3, fullBaths: 2, halfBaths: 1, kitchens: 1, livingAreas: 2, levels: Object.keys(M.RES_FACTORS.levels)[0],
  pets: Object.keys(M.RES_FACTORS.pets)[0], condition: Object.keys(M.RES_FACTORS.condition)[0],
  lastCleaned: Object.keys(M.RES_FACTORS.lastCleaned)[0], occupancy: Object.keys(M.RES_FACTORS.occupancy)[0] };
const fakeSql = async () => [{ max_sqft: 5000, essential: 1, preferred: 1, premium: 1 }];
for (const months of M.VALID_MONTHS) for (const freq of ['1 visit weekly', '2 visits weekly'])
for (const addonMode of ['none', 'every', 'once']) {
  const visits = parseInt(freq, 10) * months * 4;
  const addons = addonMode === 'none' ? [] : [{ name: 'Inside oven', occurrences: addonMode === 'every' ? visits : 1 }];
  const req = { page: 'residential', tier: 'Essential', booking: 'Monthly', months, frequency: freq, ...home, addons, extraAddons: [] };
  for (const isFirstTime of [false, true]) {
  const p = await computeBookingPricing(fakeSql, req, isFirstTime);
  p.isFirstTimeForTest = isFirstTime;
  const b = subscriptionBilling(bookingRow('residential', req, p), 'test');
  const where = `residential ${months}mo ${freq} ${addonMode}`;
  ok(b && b.taxRate === 0 && !b.lineItems.some(l => l.price_data.product_data.name.startsWith('Florida sales tax')), `${where}: taxed`);
  ok(b && Math.abs(b.bookingCents - Math.round(p.finalTotal * 100)) <= Math.max(2, months * 2), `${where} ft=${isFirstTime}: plan bills ${b && b.bookingCents} != quote ${Math.round(p.finalTotal * 100)}`);
  // A 6- or 12-month plan keeps its first-time 10% for the whole term, as quoted.
  if (months >= 6) ok(b.firstTimeCreditCents === 0, `${where}: term plan got a one-bill credit`);
  else ok(isFirstTime ? b.firstTimeCreditCents > 0 : b.firstTimeCreditCents === 0, `${where} ft=${isFirstTime}: credit ${b.firstTimeCreditCents}`);
  }
}

ok(taxRateFor('commercial') === 0.06 && taxRateFor('residential') === 0, 'tax rates');

console.log(`${checks} checks`);
if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  failures.slice(0, 25).forEach(x => console.error('  ' + x));
  process.exit(1);
}
console.log('PASS — subscriptions bill the quoted visits, add-ons and sales tax');
