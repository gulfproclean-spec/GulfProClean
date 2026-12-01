// Vacation rental turnover pricing: checks that the turnover model prices
// where it was set (near Panama City Beach turnover rates), never below its
// cost floor, matches between calculator and server, leaves ordinary home
// pricing untouched, and charges dirty linens at $12 per piece.
//
//   node test-turnover-pricing.mjs
import { computeBookingPricing, resolveSingleAddonPrice, PricingError } from './functions/_lib/pricing.js';
const OFFER_NOW = Date.parse('2026-12-01T18:00:00Z'); // while the new-customer offer runs (it ends Dec 7 2026)
const MODEL = globalThis.GPC_PRICING;

const sql = async () => [{ max_sqft: 5000, essential: 0, preferred: 0, premium: 0 }];
const TURN = 'Vacation rental turnover';
const TIERS = ['Essential', 'Preferred', 'Premium'];
const PLANS = [
  { booking: 'One-time', months: 1 }, { booking: 'Monthly', months: 0.5 },
  { booking: 'Monthly', months: 1 }, { booking: 'Monthly', months: 6 }, { booking: 'Monthly', months: 12 },
];
const BASE = { kitchens: 1, livingAreas: 1, halfBaths: 0, pets: 'No pets', levels: 'Single story' };

let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL', msg); } };
async function rejects(fn, msg) {
  try { await fn(); ok(false, msg + ' (did not reject)'); }
  catch (e) { ok(e instanceof PricingError, msg + ' (' + e.message + ')'); }
}

// 1. The four rentals the turnover rates were set against.
const EXPECT = {
  '2BR/1BA 800':  [{ sqft: 800,  bedrooms: 2, fullBaths: 1 }, [155, 200, 250]],
  '3BR/2BA 1000': [{ sqft: 1000, bedrooms: 3, fullBaths: 2 }, [195, 250, 310]],
  '3BR/2BA 1250': [{ sqft: 1250, bedrooms: 3, fullBaths: 2 }, [205, 260, 325]],
  '3BR/2BA 1350': [{ sqft: 1350, bedrooms: 3, fullBaths: 2 }, [210, 265, 335]],
};
for (const [label, [p, prices]] of Object.entries(EXPECT)) {
  TIERS.forEach((t, i) => {
    const q = MODEL.quote('residential', { ...BASE, ...p, propertyUse: TURN }, t);
    ok(q.price === prices[i], `${label} ${t}: ${q.price} != ${prices[i]}`);
    ok(q.turnover === true, `${label} ${t} not flagged turnover`);
  });
}

// 2. Grid: never below cost floor, always below the same home's full clean,
//    condition/last-cleaned/occupancy have no effect, server == calculator.
const LIFE = [
  { condition: 'Average', lastCleaned: 'Within a month', occupancy: '1–2 people' },
  { condition: Object.keys(MODEL.RES_FACTORS.condition).at(-1), lastCleaned: Object.keys(MODEL.RES_FACTORS.lastCleaned).at(-1), occupancy: Object.keys(MODEL.RES_FACTORS.occupancy).at(-1) },
];
for (const sqft of [500, 900, 1400, 2200, 3200]) for (const bedrooms of [0, 1, 2, 3, 4, 5]) for (const fullBaths of [1, 2, 3]) {
  for (const pets of Object.keys(MODEL.RES_FACTORS.pets)) for (const levels of Object.keys(MODEL.RES_FACTORS.levels)) for (const tier of TIERS) {
    const prop = { ...BASE, sqft, bedrooms, fullBaths, pets, levels };
    const a = MODEL.quote('residential', { ...prop, ...LIFE[0], propertyUse: TURN }, tier);
    const b = MODEL.quote('residential', { ...prop, ...LIFE[1], propertyUse: TURN }, tier);
    const home = MODEL.quote('residential', { ...prop, ...LIFE[0] }, tier);
    ok(a.price === b.price, `condition changed turnover price ${JSON.stringify(prop)} ${tier}`);
    // Rounding to the nearest $5 can land up to $2.50 under the floor, as it
    // does for home pricing.
    ok(a.price >= a.costFloor - 2.5, `turnover below cost floor ${JSON.stringify(prop)} ${tier}`);
    ok(a.price <= home.price, `turnover above full clean ${JSON.stringify(prop)} ${tier}`);
    for (const plan of PLANS) ok(MODEL.recurringPerVisit(a, plan.booking, plan.months) >= Math.min(a.recurringCostFloor, a.price) - 1e-9, 'plan below floor');
  }
}

// 3. Server charges what the calculator shows, for every tier and plan.
for (const [label, [p]] of Object.entries(EXPECT)) for (const tier of TIERS) for (const plan of PLANS) for (const first of [false, true]) {
  const input = { page: 'residential', tier, booking: plan.booking, months: plan.months,
    frequency: '1 visit weekly', ...BASE, ...p, propertyUse: TURN,
    condition: '', lastCleaned: '', occupancy: '', addons: [{ name: 'Laundry wash/dry/fold', occurrences: 1 }], extraAddons: [] };
  const r = await computeBookingPricing(sql, input, first, { now: OFFER_NOW });
  const est = MODEL.quote('residential', { ...BASE, ...p, propertyUse: TURN }, tier);
  // Every visit is the plan price; a new customer on a Biweekly or Monthly
  // plan gets half the first visit off as its own amount.
  const expectPer = est.price * (1 - MODEL.appliedDiscountPct(est, plan.booking, plan.months));
  ok(Math.abs(r.perVisit - expectPer) < 1e-9, `${label} ${tier} ${plan.months} perVisit ${r.perVisit} != ${expectPer}`);
  const offer = first && plan.booking === 'Monthly' && (plan.months === 0.5 || plan.months === 1);
  const expectOff = offer ? Math.round(MODEL.recurringPerVisit(est, plan.booking, plan.months) * 0.5 * 100) / 100 : 0;
  ok(Math.abs(r.firstVisitDiscount - expectOff) < 1e-9, `${label} ${tier} ${plan.months} first visit off ${r.firstVisitDiscount} != ${expectOff}`);
  ok(r.standardPrice === est.price, `${label} ${tier} standard price`);
  ok(r.propertyUse === TURN, `${label} propertyUse not returned`);
}

// 4. Home bookings are unchanged: no propertyUse == "Home" == the old model.
const homeProp = { ...BASE, sqft: 1800, bedrooms: 3, fullBaths: 2, condition: 'Average', lastCleaned: '1–3 months', occupancy: '3–4 people' };
for (const tier of TIERS) {
  const none = MODEL.quote('residential', homeProp, tier);
  const home = MODEL.quote('residential', { ...homeProp, propertyUse: 'Home' }, tier);
  ok(none.price === home.price && none.costFloor === home.costFloor && none.turnover === false, `home changed ${tier}`);
  const r1 = await computeBookingPricing(sql, { page: 'residential', tier, booking: 'One-time', months: 1, frequency: '', ...homeProp, addons: [] }, false);
  ok(r1.standardPrice === none.price && r1.propertyUse === 'Home', `server home ${tier}`);
}

// 5. Guards.
const turnInput = { page: 'residential', tier: 'Essential', booking: 'One-time', months: 1, frequency: '', ...BASE, ...EXPECT['3BR/2BA 1000'][0], propertyUse: TURN };
// Dirty linen change: $12 x count on a turnover, refused without a count.
await rejects(() => computeBookingPricing(sql, { ...turnInput, addons: [{ name: 'Bed linen change', occurrences: 1 }] }, false), 'linen on turnover without count');
await rejects(() => computeBookingPricing(sql, { ...turnInput, linens: 0, addons: [{ name: 'Bed linen change', occurrences: 1 }] }, false), 'linen on turnover with 0');
await rejects(() => computeBookingPricing(sql, { ...turnInput, linens: 2.5, addons: [] }, false), 'fractional linen count');
await rejects(() => computeBookingPricing(sql, { ...turnInput, linens: 31, addons: [] }, false), 'linen count over max');
await rejects(() => computeBookingPricing(sql, { ...turnInput, addons: [], extraAddons: [{ name: 'Bed linen change' }] }, false), 'linen extra on turnover without count');
for (const n of [1, 5, 8, 10, 30]) {
  const r = await computeBookingPricing(sql, { ...turnInput, linens: n, addons: [{ name: 'Bed linen change', occurrences: 1 }] }, false);
  ok(r.addonsTotalAmount === 12 * n && r.linens === n, `turnover ${n} linens = ${r.addonsTotalAmount}`);
  const rec = await computeBookingPricing(sql, { ...turnInput, booking: 'Monthly', months: 1, frequency: '1 visit weekly', linens: n, addons: [{ name: 'Bed linen change', occurrences: 2 }] }, false);
  ok(rec.addonsTotalAmount === 24 * n, `turnover ${n} linens on 2 visits = ${rec.addonsTotalAmount}`);
  const ex = await computeBookingPricing(sql, { ...turnInput, linens: n, addons: [], extraAddons: [{ name: 'Bed linen change' }] }, false);
  ok(ex.extraAddonsTotal === 12 * n, `turnover ${n} linens extra = ${ex.extraAddonsTotal}`);
  ok(resolveSingleAddonPrice('residential', 'Bed linen change', { propertyUse: TURN, linens: n }, 1) === 12 * n, `single add-on ${n} linens`);
  ok(MODEL.quote('residential', { ...BASE, ...EXPECT['3BR/2BA 1000'][0], propertyUse: TURN, linens: n }, 'Essential').price === 195, 'linens change base price');
}
await rejects(() => computeBookingPricing(sql, { ...turnInput, propertyUse: 'Hotel' }, false), 'unknown property use');
await rejects(() => computeBookingPricing(sql, { ...turnInput, condition: 'Spotless-ish' }, false), 'bad condition on turnover');
await rejects(() => computeBookingPricing(sql, { ...turnInput, propertyUse: 'Home', condition: '', lastCleaned: '', occupancy: '' }, false), 'home without condition');
const homeLinen = await computeBookingPricing(sql, { page: 'residential', tier: 'Essential', booking: 'One-time', months: 1, frequency: '', ...homeProp, addons: [{ name: 'Bed linen change', occurrences: 1 }] }, false);
ok(homeLinen.addonsTotalAmount === 12, 'home bed linen still $12');
ok(resolveSingleAddonPrice('residential', 'Bed linen change', { propertyUse: TURN }, 1) === null, 'single add-on linen turnover without count');
const homeCount = await computeBookingPricing(sql, { page: 'residential', tier: 'Essential', booking: 'One-time', months: 1, frequency: '', ...homeProp, linens: 9, addons: [{ name: 'Bed linen change', occurrences: 1 }] }, false);
ok(homeCount.addonsTotalAmount === 12 && homeCount.linens === undefined, 'home ignores linen count');
ok(resolveSingleAddonPrice('residential', 'Bed linen change', {}, 1) === 12, 'single add-on bed linen home');
ok(resolveSingleAddonPrice('residential', 'Laundry wash/dry/fold', { propertyUse: TURN }, 1) === 35, 'single add-on laundry turnover');

console.log(`${checks} checks, ${fails} failures`);
if (fails) process.exit(1);
