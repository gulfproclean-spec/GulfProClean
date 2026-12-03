// Commercial pricing rules: property type moves the price on every tier,
// the per-visit rate falls with visits per week, plan visits never sell
// below cost, and the new-customer offer (Nov 30 2026) is exactly 50% off the
// first visit, only for a new customer on a Biweekly or Monthly plan. The old
// 10% intro / first-month offer is gone.
//
//   node test-commercial-pricing.mjs
import './pricing-model.js';
const M = globalThis.GPC_PRICING;
const OFFER_NOW = Date.parse('2026-12-01T18:00:00Z'); // while the new-customer offer runs (it ends Dec 7 2026)

let checks = 0;
const failures = [];
const ok = (cond, msg) => { checks++; if (!cond) failures.push(msg); };

const DURING = new Date('2026-12-15T18:00:00Z');
const LAST_MINUTE = new Date('2027-02-01T05:59:00Z'); // Jan 31, 11:59 PM CST
const AFTER = new Date('2027-02-01T06:00:00Z');        // Feb 1, 12:00 AM CST

const TIERS = ['Essential', 'Preferred', 'Premium'];
const TYPES = Object.keys(M.COM_FACTORS.propertyType);
const SITES = [
  { sqft: 800,   restrooms: 1, breakRooms: 0, offices: 2,  entrances: 1 },
  { sqft: 2000,  restrooms: 2, breakRooms: 1, offices: 4,  entrances: 1 },
  { sqft: 5000,  restrooms: 3, breakRooms: 1, offices: 8,  entrances: 1 },
  { sqft: 10000, restrooms: 5, breakRooms: 2, offices: 15, entrances: 2 },
  { sqft: 25000, restrooms: 10, breakRooms: 3, offices: 30, entrances: 3 },
];
const FACTOR_SETS = [
  { occupancy: 'Light', hardFloorPct: '0–25%', afterHours: 'During business hours' },
  { occupancy: 'Very heavy', hardFloorPct: '76–100%', afterHours: 'Overnight' },
];
const PLANS = [['One-time', 1], ['Monthly', 0.5], ['Monthly', 1], ['Monthly', 6], ['Monthly', 12]];

for (const site of SITES) for (const f of FACTOR_SETS) for (const tier of TIERS)
for (const propertyType of TYPES) for (const visitsPerWeek of [1, 2, 3, 5, 7]) {
  const input = { ...site, ...f, propertyType, visitsPerWeek };
  const where = `${site.sqft} ${propertyType} ${tier} ${visitsPerWeek}x ${f.occupancy}`;
  const during = M.quote('commercial', input, tier, { now: DURING });
  const after = M.quote('commercial', input, tier, { now: AFTER });

  // No intro offer any more, and the date no longer moves the price.
  ok(!during.introApplied && !after.introApplied, `${where}: intro offer still on`);
  ok(!M.quote('commercial', input, tier, { now: LAST_MINUTE }).introApplied, `${where}: intro offer still on`);
  ok(during.price === after.price && during.price === during.regularPrice, `${where}: date moved the per-visit price`);
  // The regular price is rounded to the nearest $5, so it can sit up to
  // $2.50 under the floor; that predates this.
  ok(during.price >= during.costFloor - 2.5, `${where}: $${during.price} below floor $${during.costFloor}`);
  const minByFreq = M.COST_MODEL.commercialMinimumByFrequency;
  const minVisit = visitsPerWeek >= 4 ? minByFreq.fourPlus : visitsPerWeek >= 2 ? minByFreq.twoToThree : minByFreq.weekly;
  ok(during.price >= minVisit, `${where}: under minimum`);

  for (const [booking, months] of PLANS) {
    const plan = M.recurringPerVisit(during, booking, months);
    ok(plan >= during.recurringCostFloor - 0.5 || plan === during.price, `${where} ${booking}/${months}: plan below recurring floor`);
    const w2 = `${where} ${booking}/${months}`;
    const eligible = booking === 'Monthly' && (months === 0.5 || months === 1);
    const fv = M.newCustomerFirstVisit(during, booking, months, { firstTime: true, now: OFFER_NOW });
    // Exactly half the first visit's plan price, one visit, eligible plans only.
    ok(Math.abs(fv.total - (eligible ? Math.round(plan * 0.5 * 100) / 100 : 0)) < 1e-9, `${w2}: first visit off ${fv.total}`);
    ok(fv.visits === (eligible ? 1 : 0), `${w2}: offer covers ${fv.visits} visits`);
    ok(M.newCustomerOfferEligible(booking, months, OFFER_NOW) === eligible, `${w2}: eligibility wrong`);
    // Returning customers get nothing.
    ok(M.newCustomerFirstVisit(during, booking, months, { firstTime: false, now: OFFER_NOW }).total === 0, `${w2}: returning customer got the offer`);
    // The offer ends Dec 7 2026 at 11:59 PM Central: nothing after that.
    const ended = Date.parse('2026-12-08T06:00:00Z');
    ok(M.newCustomerFirstVisit(during, booking, months, { firstTime: true, now: ended }).total === 0, `${w2}: offer applied after it ended`);
    ok(!M.newCustomerOfferEligible(booking, months, ended), `${w2}: eligible after the offer ended`);
    ok(M.newCustomerOfferEligible(booking, months, Date.parse('2026-12-08T05:59:59Z')) === eligible, `${w2}: offer ended early`);
  }
}

// Property type changes the price on every tier for a mid-size site.
for (const tier of TIERS) for (const visitsPerWeek of [1, 3, 5]) {
  const base = { ...SITES[2], ...FACTOR_SETS[0], visitsPerWeek };
  const p = (t) => M.quote('commercial', { ...base, propertyType: t }, tier, { now: AFTER }).price;
  ok(p('Retail / high traffic') > p('Standard office'), `${tier} ${visitsPerWeek}x: retail not above office`);
  ok(p('Medical') > p('Retail / high traffic'), `${tier} ${visitsPerWeek}x: medical not above retail`);
  ok(p('Restaurant') > p('Medical'), `${tier} ${visitsPerWeek}x: restaurant not above medical`);
}

// Per-visit rate falls as visits per week rise (5,000 sq ft office).
for (const tier of TIERS) {
  const base = { ...SITES[2], ...FACTOR_SETS[0], propertyType: 'Standard office' };
  const p = (v) => M.quote('commercial', { ...base, visitsPerWeek: v }, tier, { now: AFTER }).price;
  ok(p(1) > p(3) && p(3) > p(5), `${tier}: rate does not fall with frequency (${p(1)}, ${p(3)}, ${p(5)})`);
}

// The headline rates: $0.12 / $0.051 / $0.032 per sq ft regular (Dec 3 lower-rates).
const near = (a, b) => Math.abs(a - b) < 0.001;
const [w, m, n] = M.COMMERCIAL_RATE_PER_SQFT.map(b => b.ref * M.POSITION_FACTOR);
ok(near(w, 0.12) && near(m, 0.051) && near(n, 0.032), `headline rates are ${w}, ${m}, ${n}`);

// Residential is untouched by any of this.
const home = { sqft: 1800, bedrooms: 3, fullBaths: 2, halfBaths: 1, kitchens: 1, livingAreas: 2 };
const r1 = M.quote('residential', home, 'Essential', { now: DURING });
const r2 = M.quote('residential', home, 'Essential', { now: AFTER });
ok(r1.price === r2.price && !r1.introApplied, 'residential price moved with the date');

console.log(`${checks} checks`);
if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  failures.slice(0, 25).forEach(x => console.error('  ' + x));
  process.exit(1);
}
console.log('PASS — commercial type, frequency and new-customer offer hold everywhere');
