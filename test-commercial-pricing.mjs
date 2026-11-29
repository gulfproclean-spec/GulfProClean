// Commercial pricing rules: property type moves the price on every tier,
// the per-visit rate falls with visits per week, and the limited-time intro
// price is real (ends on its date) and never sells a visit below cost.
//
//   node test-commercial-pricing.mjs
import './pricing-model.js';
const M = globalThis.GPC_PRICING;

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

  // The offer ends on its own.
  ok(!after.introApplied && after.price === after.regularPrice, `${where}: intro still on after end date`);
  ok(M.quote('commercial', input, tier, { now: LAST_MINUTE }).price === during.price, `${where}: intro ended early`);
  // The regular price shown during the offer is the price charged after it.
  ok(during.regularPrice === after.price, `${where}: regular shown $${during.regularPrice} != charged after $${after.price}`);
  // Never below cost or the minimum; never above regular; at most the advertised percentage.
  // The intro price never goes under the floor. (The regular price is rounded
  // to the nearest $5, so it can sit up to $2.50 under; that predates this.)
  ok(during.introApplied ? during.price >= during.costFloor - 0.5 : during.price >= during.costFloor - 2.5,
     `${where}: $${during.price} below floor $${during.costFloor}`);
  ok(during.price >= M.COST_MODEL.commercialMinimumVisit, `${where}: under minimum`);
  ok(during.price <= during.regularPrice, `${where}: intro above regular`);
  ok(during.price >= during.regularPrice * (1 - M.COMMERCIAL_INTRO.pct) - 5, `${where}: intro deeper than advertised`);

  // Worst case a customer can stack: longest plan plus first-time 10%, which
  // the server adds unclamped. Labor must stay under 60% of what we collect.
  for (const [booking, months] of PLANS) {
    const plan = M.recurringPerVisit(during, booking, months);
    const charged = during.price * (1 - (M.appliedDiscountPct(during, booking, months) + 0.10));
    ok(plan >= during.recurringCostFloor - 0.5 || plan === during.price, `${where} ${booking}/${months}: plan below recurring floor`);
    ok(during.laborCost / charged < 0.60, `${where} ${booking}/${months}: labor ${(100 * during.laborCost / charged).toFixed(0)}% of revenue`);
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

// The headline rates: $0.12 / $0.08 / $0.06 per sq ft regular.
const near = (a, b) => Math.abs(a - b) < 0.001;
const [w, m, n] = M.COMMERCIAL_RATE_PER_SQFT.map(b => b.ref * M.POSITION_FACTOR);
ok(near(w, 0.12) && near(m, 0.08) && near(n, 0.06), `headline rates are ${w}, ${m}, ${n}`);

// Residential is untouched by any of this.
const home = { sqft: 1800, bedrooms: 3, fullBaths: 2, halfBaths: 1, kitchens: 1, livingAreas: 2 };
const r1 = M.quote('residential', home, 'Essential', { now: DURING });
const r2 = M.quote('residential', home, 'Essential', { now: AFTER });
ok(r1.price === r2.price && !r1.introApplied, 'residential price moved with the commercial offer');

console.log(`${checks} checks`);
if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  failures.slice(0, 25).forEach(x => console.error('  ' + x));
  process.exit(1);
}
console.log('PASS — commercial type, frequency and intro pricing hold everywhere');
