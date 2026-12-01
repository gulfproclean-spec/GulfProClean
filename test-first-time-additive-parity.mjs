// Shown-vs-charged parity: book.html's computeTotals() (what the customer
// sees before paying) and functions/_lib/pricing.js's computeBookingPricing
// (what Stripe actually charges) must land on the exact same per-visit price,
// new-customer offer and final total, for homes and businesses, on every
// billing plan, first-time or returning.
//
// The new-customer offer (Nov 30 2026): 50% off the FIRST VISIT's plan price
// only, for a first-time customer on a no-contract Biweekly (months 0.5) or
// Monthly (months 1) plan. Never on One-time, 6- or 12-month plans, or add-ons.
//
//   node test-first-time-additive-parity.mjs
import { readFileSync } from 'node:fs';
import { computeBookingPricing } from './functions/_lib/pricing.js';

const MODEL = globalThis.GPC_PRICING;
const OFFER_NOW = Date.parse('2026-12-01T18:00:00Z'); // while the new-customer offer runs (it ends Dec 7 2026)

const html = readFileSync(new URL('./book.html', import.meta.url), 'utf8');
const m = html.match(/function computeTotals\(\) \{[\s\S]*?\n\}/);
if (!m) { console.error('FAILED: could not find computeTotals in book.html'); process.exit(1); }
const computeTotals = new Function('state', 'draft', `${m[0]}; return computeTotals();`);

// Minimal stand-in for the Neon tagged-template client — only the
// serviceability lookup is still queried on this path.
const BANDS = [
  { max_sqft: 1000 }, { max_sqft: 1500 }, { max_sqft: 2000 }, { max_sqft: 2500 },
  { max_sqft: 3000 }, { max_sqft: 3500 }, { max_sqft: 4000 }, { max_sqft: 5000 },
].map(b => ({ ...b, essential: 0, preferred: 0, premium: 0 }));
const sql = async () => BANDS;

const TIERS = ['Essential', 'Preferred', 'Premium'];
const PLANS = [
  { booking: 'One-time', months: 1, label: 'One-time' },
  { booking: 'Monthly', months: 0.5, label: 'Biweekly' },
  { booking: 'Monthly', months: 1, label: 'Monthly' },
  { booking: 'Monthly', months: 6, label: '6-Month Subscription' },
  { booking: 'Monthly', months: 12, label: '12-Month Subscription' },
];

const RES_HOMES = [
  { label: '1,000 2/1', sqft: 1000, bedrooms: 2, fullBaths: 1, halfBaths: 0, kitchens: 1, livingAreas: 1 },
  { label: '2,800 4/3', sqft: 2800, bedrooms: 4, fullBaths: 3, halfBaths: 1, kitchens: 1, livingAreas: 3 },
];
const RES_FACTORS = { pets: 'No pets', condition: 'Average', lastCleaned: '1–3 months',
                      levels: 'Two stories', occupancy: '3–4 people' };
// Harsh factors push the plan price toward the cost floor, so the
// floor-clamped case (planDiscountPct < nominal) is covered too.
const HARSH_RES_FACTORS = { pets: '2+ pets', condition: 'Needs attention', lastCleaned: '3+ months or never',
                             levels: 'Three+ stories', occupancy: '5+ people' };

const COM_SITES = [
  { label: 'small 800', sqft: 800,  restrooms: 1, breakRooms: 0, offices: 2, entrances: 1, areas: 2 },
  { label: 'office 4k', sqft: 4000, restrooms: 4, breakRooms: 1, offices: 8, entrances: 2, areas: 6 },
];
const COM_FACTORS = { propertyType: 'Retail / high traffic', occupancy: 'Moderate',
                      hardFloorPct: '51–75%', afterHours: 'After close' };

let checks = 0, failures = [];
const near = (a, b) => Math.abs(a - b) < 0.005;
const round2 = n => Math.round(n * 100) / 100;

async function check(page, site, factors, tier, plan, frequency) {
  const modelInput = { ...site, ...factors };
  delete modelInput.label;
  // Commercial: the calculator passes visits per week (one-time = weekly).
  if (page === 'commercial') modelInput.visitsPerWeek = plan.booking === 'One-time' ? 1 : (parseInt(frequency, 10) || 1);

  const est = MODEL.quote(page, modelInput, tier);
  const shownPerVisit = MODEL.recurringPerVisit(est, plan.booking, plan.months);
  const eligiblePlan = plan.booking === 'Monthly' && (plan.months === 0.5 || plan.months === 1);

  for (const isFirstTime of [true, false]) {
    const server = await computeBookingPricing(sql, {
      page, tier, booking: plan.booking, months: plan.months, frequency,
      ...modelInput, addons: [], extraAddons: [],
    }, isFirstTime, { now: OFFER_NOW });

    const client = computeTotals(
      { isFirstTime, extraAddons: [], now: OFFER_NOW },
      {
        page, booking: plan.booking, months: plan.months, frequency,
        standardPrice: est.price, afterBooking: shownPerVisit,
        visitsCount: server.visitsCount, billedVisits: server.billedVisits,
        addonsTotalAmount: 0, allAddonPricing: {},
        taxRate: server.taxRate, bookingLabel: plan.label,
      }
    );

    const where = `${page} ${tier} ${site.label} ${plan.label} ${frequency} ft=${isFirstTime}`;

    checks++;
    if (!near(server.perVisit, client.perVisit))
      failures.push(`${where}: server perVisit $${server.perVisit.toFixed(3)} vs client $${client.perVisit.toFixed(3)}`);

    checks++;
    if (!near(server.finalTotal, client.finalTotal))
      failures.push(`${where}: server total $${server.finalTotal.toFixed(2)} vs client $${client.finalTotal.toFixed(2)}`);

    // The offer is exactly half the first visit, on eligible plans, for new
    // customers only; shown and charged agree.
    checks++;
    const expectedOff = isFirstTime && eligiblePlan ? round2(shownPerVisit * 0.5) : 0;
    if (!near(server.firstVisitDiscount, expectedOff))
      failures.push(`${where}: server first visit off $${server.firstVisitDiscount} vs expected $${expectedOff}`);
    checks++;
    if (!near(client.firstVisitDiscount, expectedOff))
      failures.push(`${where}: client first visit off $${client.firstVisitDiscount} vs expected $${expectedOff}`);

    // Every visit is charged at the plan price; the offer is not spread out.
    checks++;
    if (!near(server.perVisit, shownPerVisit))
      failures.push(`${where}: per visit $${server.perVisit} carries more than the plan discount ($${shownPerVisit})`);
  }
}

for (const tier of TIERS) {
  for (const site of RES_HOMES) for (const plan of PLANS) {
    await check('residential', site, RES_FACTORS, tier, plan, '1 visit weekly');
    await check('residential', site, HARSH_RES_FACTORS, tier, plan, '1 visit weekly');
  }
  for (const site of COM_SITES) for (const plan of PLANS.filter(p => p.booking === 'One-time' || MODEL.COMMERCIAL_VALID_MONTHS.includes(p.months))) {
    for (const f of ['1 visit weekly', '3 visits weekly', '5 visits weekly']) {
      await check('commercial', site, COM_FACTORS, tier, plan, f);
    }
  }
}

console.log(`${checks} checks`);
if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  failures.slice(0, 20).forEach(f => console.error('  ' + f));
  process.exit(1);
}
console.log('PASS — shown price and charged price agree, including the 50% first-visit offer');
