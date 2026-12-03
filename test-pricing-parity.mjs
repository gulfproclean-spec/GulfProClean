// Parity test: the price the calculator SHOWS must equal the price the server
// CHARGES, for every tier x property x billing plan.
//
// This exists because they once didn't. The calculators moved to the
// pricing-model.js engine and a new discount ladder while functions/_lib/
// pricing.js kept pricing off the sq-ft bands and the old percentages. Nothing
// caught it, because nothing compared them. Now something does.
//
//   node test-pricing-parity.mjs
import { computeBookingPricing } from './functions/_lib/pricing.js';
const MODEL = globalThis.GPC_PRICING;

// Minimal stand-in for the Neon tagged-template client. The only query the
// pricing path still makes is the serviceability lookup.
const BANDS = [
  { max_sqft: 1000 }, { max_sqft: 1500 }, { max_sqft: 2000 }, { max_sqft: 2500 },
  { max_sqft: 3000 }, { max_sqft: 3500 }, { max_sqft: 4000 }, { max_sqft: 5000 },
].map(b => ({ ...b, essential: 0, preferred: 0, premium: 0 }));
const sql = async () => BANDS;

const TIERS = ['Essential', 'Preferred', 'Premium'];
const PLANS = [
  { booking: 'One-time', months: 1 },
  { booking: 'Monthly', months: 0.5 },
  { booking: 'Monthly', months: 1 },
  { booking: 'Monthly', months: 6 },
  { booking: 'Monthly', months: 12 },
];

const RES_HOMES = [
  { label: '1,000 2/1', sqft: 1000, bedrooms: 2, fullBaths: 1, halfBaths: 0, kitchens: 1, livingAreas: 1 },
  { label: '1,800 3/2', sqft: 1800, bedrooms: 3, fullBaths: 2, halfBaths: 1, kitchens: 1, livingAreas: 2 },
  { label: '2,800 4/3', sqft: 2800, bedrooms: 4, fullBaths: 3, halfBaths: 1, kitchens: 1, livingAreas: 3 },
  { label: '4,000 5/4', sqft: 4000, bedrooms: 5, fullBaths: 4, halfBaths: 2, kitchens: 1, livingAreas: 4 },
];
const RES_FACTORS = { pets: 'No pets', condition: 'Average', lastCleaned: '1–3 months',
                      levels: 'Two stories', occupancy: '3–4 people' };

const COM_SITES = [
  { label: 'office 4k',  sqft: 4000,  restrooms: 4, breakRooms: 1, offices: 8,  entrances: 2, areas: 6 },
  { label: 'retail 5k',  sqft: 5000,  restrooms: 6, breakRooms: 2, offices: 4,  entrances: 3, areas: 9 },
];
const COM_FACTORS = { propertyType: 'Retail / high traffic', occupancy: 'Moderate',
                      hardFloorPct: '51–75%', afterHours: 'After close' };

let checks = 0, failures = [];
const near = (a, b) => Math.abs(a - b) < 0.005;

async function check(page, site, factors, tier, plan, frequency) {
  const modelInput = { ...site, ...factors };
  delete modelInput.label;
  // Commercial: the calculator passes visits per week (one-time = weekly).
  if (page === 'commercial') modelInput.visitsPerWeek = plan.booking === 'One-time' ? 1 : (parseInt(frequency, 10) || 1);
  // Residential: the calculator passes visits per week too, which prices a
  // plan visit below a one-time visit ("Every 2 weeks" = 0.5).
  else modelInput.visitsPerWeek = plan.booking === 'One-time' ? 1 : MODEL.residentialVisitsPerWeek(frequency);

  // What the calculator shows the customer.
  const est = MODEL.quote(page, modelInput, tier);
  const shownPerVisit = MODEL.recurringPerVisit(est, plan.booking, plan.months);

  // What the server would charge.
  const server = await computeBookingPricing(sql, {
    page, tier, booking: plan.booking, months: plan.months, frequency,
    ...modelInput, addons: [], extraAddons: [],
  }, false);

  checks++;
  const where = `${page} ${tier} ${site.label} ${plan.booking}/${plan.months}mo`;
  const shownStandard = MODEL.standardPriceFor(est, plan.booking);
  if (!near(server.standardPrice, shownStandard)) {
    failures.push(`${where}: standard shown $${shownStandard} vs charged $${server.standardPrice}`);
  }
  // A plan visit never costs more than a one-time clean of the same place.
  if (shownPerVisit > est.price + 0.001) failures.push(`${where}: plan visit $${shownPerVisit} above one-time $${est.price}`);
  if (!near(server.perVisit, shownPerVisit)) {
    failures.push(`${where}: per-visit shown $${shownPerVisit.toFixed(2)} vs charged $${server.perVisit.toFixed(2)}`);
  }
  // Tax: commercial only.
  const expectedTax = page === 'commercial' ? 0.06 : 0;
  if (!near(server.taxRate, expectedTax)) {
    failures.push(`${where}: taxRate ${server.taxRate}, expected ${expectedTax}`);
  }
  // Total must be exactly per-visit x billed visits (no add-ons here), plus
  // tax. Plans are priced on 52 weeks a year: every 2 weeks bills 2 weeks of
  // visits, monthly bills 52/12 weeks, and a 6- or 12-month plan covers 26 or
  // 52 weeks, which it also schedules.
  const vpw = page === 'residential' ? MODEL.residentialVisitsPerWeek(frequency) : (parseInt(frequency, 10) || 1);
  const weeksBilled = { 0.5: 2, 1: 52 / 12, 6: 26, 12: 52 }[plan.months];
  const weeksScheduled = { 0.5: 2, 1: 4, 6: 26, 12: 52 }[plan.months];
  const billed = plan.booking === 'One-time' ? 1 : vpw * weeksBilled;
  const scheduled = plan.booking === 'One-time' ? 1 : vpw * weeksScheduled;
  if (!near(server.billedVisits, billed)) failures.push(`${where}: billed ${server.billedVisits} visits, expected ${billed}`);
  if (server.visitsCount !== scheduled) failures.push(`${where}: scheduled ${server.visitsCount} visits, expected ${scheduled}`);
  // Commercial takes its first-month 10% (intro or first-time) off once.
  const expectedSubtotal = server.perVisit * billed - (server.firstMonthDiscount || 0);
  if (page === 'commercial' && est.introApplied) {
    const fm = MODEL.commercialFirstMonth(est, plan.booking, plan.months, modelInput.visitsPerWeek, {});
    if (!near(server.firstMonthDiscount, fm.total)) failures.push(where + ': first month ' + server.firstMonthDiscount + ' vs shown ' + fm.total);
  }
  if (!near(server.finalTotal, expectedSubtotal * (1 + expectedTax))) {
    failures.push(`${where}: finalTotal $${server.finalTotal.toFixed(2)} != subtotal $${expectedSubtotal.toFixed(2)} + tax`);
  }
}

for (const tier of TIERS) {
  for (const site of RES_HOMES) for (const plan of PLANS) {
    for (const f of ['Every 4 weeks', 'Every 2 weeks', '1 visit weekly']) {
      if (plan.booking !== 'One-time' && !MODEL.residentialFrequencyAllowed(f, plan.months)) continue;
      await check('residential', site, RES_FACTORS, tier, plan, f);
    }
  }
  // Commercial offers every plan: biweekly, monthly, and 6- or 12-month terms.
  for (const site of COM_SITES) for (const plan of PLANS.filter(p => p.booking === 'One-time' || MODEL.COMMERCIAL_VALID_MONTHS.includes(p.months))) {
    for (const f of ['1 visit weekly', '3 visits weekly', '5 visits weekly']) {
      await check('commercial', site, COM_FACTORS, tier, plan, f);
    }
  }
}

// Every advertised percentage must actually be DELIVERED, on every property.
//
// This is the regression guard for the cost-floor bug: the recurring price was
// clamped at the ONE-TIME cost floor, which sat above market on essentially
// every home, so "up to 20% off" delivered 0.0%. If this block starts failing,
// the plan picker is advertising a discount the engine will not give.
const ADVERTISED = [[0.5, 0.05], [1, 0.07], [6, 0.10], [12, 0.15]];
const DELIVERY_HOMES = [
  { label: 'small',  sqft: 1000, bedrooms: 2, fullBaths: 1, halfBaths: 0, kitchens: 1, livingAreas: 1 },
  { label: 'mid',    sqft: 1800, bedrooms: 3, fullBaths: 2, halfBaths: 1, kitchens: 1, livingAreas: 2 },
  { label: 'large',  sqft: 2800, bedrooms: 4, fullBaths: 3, halfBaths: 1, kitchens: 1, livingAreas: 3 },
  { label: 'xlarge', sqft: 4000, bedrooms: 5, fullBaths: 4, halfBaths: 2, kitchens: 1, livingAreas: 4 },
];
// Worst case for the floor: dirtiest condition, most hours, so the highest
// cost floor. If the discount survives here it survives everywhere.
const HARSH = { pets: '2+ pets', condition: 'Needs attention', lastCleaned: '3+ months or never',
                levels: 'Three+ stories', occupancy: '5+ people' };

for (const tier of TIERS) {
  for (const home of DELIVERY_HOMES) {
    const input = { ...home, ...HARSH };
    delete input.label;
    const est = MODEL.quote('residential', input, tier);
    for (const [months, pct] of ADVERTISED) {
      checks++;
      const delivered = MODEL.appliedDiscountPct(est, 'Monthly', months);
      if (!near(delivered, pct)) {
        failures.push(`${tier} ${home.label} ${months}mo: advertised ${(pct * 100).toFixed(0)}%, `
          + `delivers ${(delivered * 100).toFixed(1)}%`);
      }
    }
    // The floor must still bite somewhere, or it is not protecting anything.
    checks++;
    if (MODEL.recurringPerVisit(est, 'Monthly', 12) < est.recurringCostFloor - 0.01) {
      failures.push(`${tier} ${home.label}: recurring price fell below the recurring cost floor`);
    }
  }
}

// A recurring plan must NEVER cost more per visit than the one-time price.
//
// This is the guard for the "$1,260 total, $1,264 final price" bug: price is
// rounded to the nearest $5 and the cost floor is not, so the clamp could land
// above the standard price and a discount plan came out more expensive. Swept
// across a wide grid because it only showed up on specific roundings.
{
  const CONDITIONS = ['Well kept', 'Average', 'Needs attention'];
  const CLEANED = ['Within a month', '1–3 months', '3+ months or never'];
  for (const tier of TIERS) {
    for (let bd = 1; bd <= 5; bd++) {
      for (const sqft of [800, 1000, 1300, 1600, 1900, 2200, 2600, 3000, 3600, 4200]) {
        for (const condition of CONDITIONS) {
          for (const lastCleaned of CLEANED) {
            const est = MODEL.quote('residential', {
              sqft, bedrooms: bd, fullBaths: Math.max(1, bd - 1), halfBaths: bd > 2 ? 1 : 0,
              kitchens: 1, livingAreas: 2, pets: '1 pet', condition, lastCleaned,
              levels: 'Two stories', occupancy: '3–4 people',
            }, tier);
            for (const [months] of ADVERTISED) {
              checks++;
              const per = MODEL.recurringPerVisit(est, 'Monthly', months);
              if (per > est.price + 0.001) {
                failures.push(`${tier} ${sqft}sqft ${bd}bd ${months}mo: recurring $${per.toFixed(2)} `
                  + `EXCEEDS one-time $${est.price}`);
              }
            }
          }
        }
      }
    }
  }
}

// The ladder is stated in exactly one place.
const LADDER = [[0.5, 0.05], [1, 0.07], [6, 0.10], [12, 0.15]];
for (const [m, pct] of LADDER) {
  checks++;
  if (!near(MODEL.monthlyDiscountFor(m), pct)) {
    failures.push(`ladder: ${m}mo is ${MODEL.monthlyDiscountFor(m)}, expected ${pct}`);
  }
}

// A residential property above the top band must be refused, not priced.
try {
  await computeBookingPricing(sql, {
    page: 'residential', tier: 'Preferred', booking: 'One-time', months: 1,
    frequency: '1 visit weekly', sqft: 7000, bedrooms: 6, fullBaths: 5, halfBaths: 1,
    kitchens: 2, livingAreas: 5, ...RES_FACTORS, addons: [], extraAddons: [],
  }, false);
  failures.push('oversized property was priced instead of refused');
} catch (e) { /* expected */ }
checks++;

// Commercial: up to 5,000 sq ft is priced; anything over gets special pricing
// (a custom quote), so the server refuses to price it.
for (const [sqft, priced] of [[5000, true], [5001, false], [6000, false], [12000, false]]) {
  let refused = false;
  try {
    await computeBookingPricing(sql, {
      page: 'commercial', tier: 'Essential', booking: 'Monthly', months: 1, frequency: '1 visit weekly',
      sqft, restrooms: 4, breakRooms: 1, offices: 8, entrances: 2, areas: 6, ...COM_FACTORS, addons: [], extraAddons: [],
    }, false);
  } catch (e) { refused = /special pricing/.test(e.message); }
  checks++;
  if (refused === priced) failures.push(`commercial ${sqft} sq ft: ${priced ? 'refused' : 'priced'}`);
}

console.log(`${checks} checks`);
if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  failures.forEach(f => console.error('  ' + f));
  process.exit(1);
}
console.log('PASS — shown price and charged price agree everywhere');
