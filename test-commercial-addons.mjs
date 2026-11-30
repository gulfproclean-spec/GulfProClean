// Commercial add-ons by business type, and no-contract plans.
//   node test-commercial-addons.mjs
import './pricing-model.js';
import { computeBookingPricing, resolveSingleAddonPrice } from './functions/_lib/pricing.js';
const M = globalThis.GPC_PRICING;

let checks = 0;
const failures = [];
const ok = (cond, msg) => { checks++; if (!cond) failures.push(msg); };

const TYPES = Object.keys(M.COM_FACTORS.propertyType);
const SITES = [
  { sqft: 800, restrooms: 1, breakRooms: 0, offices: 2, entrances: 1, areas: 0 },
  { sqft: 5000, restrooms: 3, breakRooms: 1, offices: 8, entrances: 1, areas: 1 },
  { sqft: 25000, restrooms: 10, breakRooms: 3, offices: 30, entrances: 3, areas: 3 },
];
const FLOORS = Object.keys(M.COM_FACTORS.hardFloorPct);
const base = { occupancy: 'Moderate', afterHours: Object.keys(M.COM_FACTORS.afterHours)[0] };

// Every business type has its included scope and at least six add-ons.
for (const t of TYPES) {
  ok(Array.isArray(M.COMMERCIAL_INCLUDED[t]) && M.COMMERCIAL_INCLUDED[t].length >= 4, `${t}: no included scope`);
  ok(M.commercialAddonsFor(t).length >= 6, `${t}: too few add-ons`);
}
ok(M.commercialAddonsFor('Restaurant').includes('Kitchen equipment degreasing'), 'restaurant lacks kitchen degreasing');
ok(!M.commercialAddonsFor('Standard office').includes('Kitchen equipment degreasing'), 'office offered kitchen degreasing');
ok(M.commercialAddonsFor('Medical').includes('Exam room touch-point disinfection'), 'medical lacks exam room disinfection');
ok(!M.commercialAddonsFor('Restaurant').includes('Floor strip & wax'), 'restaurant offered VCT strip & wax');

for (const site of SITES) for (const hardFloorPct of FLOORS) for (const propertyType of TYPES)
for (const tier of ['Essential', 'Premium']) for (const [booking, months, frequency] of [['One-time', 1, ''], ['Monthly', 1, '3 visits weekly']]) {
  const input = { ...site, ...base, hardFloorPct, propertyType };
  const where = `${site.sqft} ${propertyType} ${hardFloorPct} ${tier} ${booking}`;
  const offered = M.commercialAddonsFor(propertyType);
  for (const name of Object.keys(M.COMMERCIAL_ADDONS)) {
    const unit = M.commercialAddonUnitPrice(name, input);
    if (!offered.includes(name)) { ok(unit === null, `${where}: ${name} priced though not offered`); continue; }
    ok(Number.isInteger(unit) && unit >= M.COMMERCIAL_ADDONS[name].min, `${where}: ${name} ${unit} under its minimum`);
    // Adding to an existing booking prices the same as at checkout.
    ok(resolveSingleAddonPrice('commercial', name, { ...input, areas: String(site.areas) }) === unit, `${where}: ${name} later add-on price differs`);
  }
  // Over 5,000 sq ft gets special pricing: the server refuses an automatic price.
  if (M.commercialNeedsSpecialPricing(site.sqft)) {
    let refused = false;
    try { await computeBookingPricing(null, { page: 'commercial', tier, booking, months, frequency, ...input, addons: [], extraAddons: [] }, false); }
    catch (e) { refused = /special pricing/.test(e.message); }
    ok(refused, `${where}: over 5,000 sq ft was priced instead of sent to a custom quote`);
    continue;
  }
  // The server charges the add-on prices the calculator shows.
  const server = await computeBookingPricing(null, {
    page: 'commercial', tier, booking, months, frequency, ...input,
    addons: offered.map(name => ({ name, occurrences: 1 })), extraAddons: [],
  }, false);
  for (const a of server.resolvedAddons) ok(a.unitPrice === M.commercialAddonUnitPrice(a.name, input), `${where}: server ${a.name} ${a.unitPrice} != shown`);
  // An add-on the business type doesn't offer is refused.
  const notOffered = Object.keys(M.COMMERCIAL_ADDONS).find(n => !offered.includes(n));
  if (notOffered) {
    let refused = false;
    try { await computeBookingPricing(null, { page: 'commercial', tier, booking, months, frequency, ...input, addons: [{ name: notOffered, occurrences: 1 }], extraAddons: [] }, false); }
    catch (e) { refused = true; }
    ok(refused, `${where}: server accepted ${notOffered}`);
  }
}

// Floor add-ons follow the floor mix, not the whole building.
const office = { ...SITES[1], ...base, propertyType: 'Standard office' };
const carpetMostly = M.commercialAddonUnitPrice('Carpet extraction', { ...office, hardFloorPct: '0–25%' });
const carpetLittle = M.commercialAddonUnitPrice('Carpet extraction', { ...office, hardFloorPct: '76–100%' });
ok(carpetMostly > carpetLittle, `carpet extraction ignores floor mix (${carpetMostly} vs ${carpetLittle})`);
const waxLittle = M.commercialAddonUnitPrice('Floor strip & wax', { ...office, hardFloorPct: '0–25%' });
const waxMostly = M.commercialAddonUnitPrice('Floor strip & wax', { ...office, hardFloorPct: '76–100%' });
ok(waxMostly > waxLittle, `strip & wax ignores floor mix (${waxLittle} vs ${waxMostly})`);

// Commercial offers 6- and 12-month terms too: 26 or 52 weeks of visits.
for (const months of [6, 12]) {
  const p = await computeBookingPricing(null, { page: 'commercial', tier: 'Essential', booking: 'Monthly', months, frequency: '2 visits weekly', ...office, hardFloorPct: '26–50%', addons: [], extraAddons: [] }, false);
  ok(p.visitsCount === 2 * (months === 12 ? 52 : 26) && p.billedVisits === p.visitsCount, `commercial ${months}-month term covers ${p.visitsCount} visits`);
  ok(p.monthlyDiscountPct > 0, `commercial ${months}-month term has no discount`);
}
// Other plan lengths are still refused.
for (const months of [2, 3, 24]) {
  let refused = false;
  try { await computeBookingPricing(null, { page: 'commercial', tier: 'Essential', booking: 'Monthly', months, frequency: '1 visit weekly', ...office, hardFloorPct: '26–50%', addons: [], extraAddons: [] }, false); }
  catch (e) { refused = true; }
  ok(refused, `commercial ${months}-month plan accepted`);
}

console.log(`${checks} checks`);
if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  failures.slice(0, 25).forEach(x => console.error('  ' + x));
  process.exit(1);
}
console.log('PASS — add-ons follow the business type and match the server; 6- and 12-month terms cover 26 or 52 weeks');
