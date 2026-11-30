// What actually gets charged. Client-submitted totals are never trusted —
// only raw selections (property details, tier, frequency, add-on picks).
//
// This file used to be a hand-maintained *mirror* of the calculators' math,
// with its own copy of the price bands and the discount ladder. It drifted:
// the calculators moved to the pricing-model.js engine and a new ladder while
// this file kept pricing off the sq-ft bands and the old percentages, so the
// price a customer was shown and the price Stripe charged were computed by two
// different engines and disagreed by up to 23%.
//
// It is no longer a mirror. It imports the same engine the browser does, so
// there is one definition of price, one discount ladder, and one cost floor.
// pricing_tiers is now used only to decide whether a property size is
// serviceable at all — never to compute a price.
import '../../pricing-model.js';

const MODEL = globalThis.GPC_PRICING;
if (!MODEL) throw new Error('pricing-model.js did not load — GPC_PRICING is undefined');

export class PricingError extends Error {}

export const monthlyDiscountFor = MODEL.monthlyDiscountFor;
export const VALID_MONTHS = MODEL.VALID_MONTHS;

// Florida sales tax: commercial cleaning is taxable, residential is not.
// Stripe subscription billing reads the same rate (subscription-billing.js).
export const taxRateFor = (page) => (page === 'commercial' ? 0.06 : 0);

const RESIDENTIAL_FREQ_ADJ = {
  "1 visit weekly": 0,
  "2 visits weekly": 0,
  "3 visits weekly": 0,
  "4 visits weekly": 0,
  "5 visits weekly": 0,
  "6 visits weekly": 0,
  "7 visits weekly": 0,
};

const RESIDENTIAL_ADDON_CATALOG = {
  "Inside refrigerator": 40, "Inside oven": 40, "Refrigerator + oven": 70,
  "Interior windows (package)": 110, "Baseboard detail": 75, "Inside cabinets": 100,
  "Laundry wash/dry/fold": 35, "Bed linen change": 12, "Pet hair surcharge": 37,
  "Heavy sand removal": 55, "Patio / balcony": 47, "Garage sweep": 62,
};

const COMMERCIAL_FREQ_ADJ = { "1 visit weekly": 0, "2 visits weekly": 0, "3 visits weekly": 0, "4 visits weekly": 0, "5 visits weekly": 0, "6 visits weekly": 0, "7 visits weekly": 0 };
const COMMERCIAL_OCCUPANCY_ADJ = { "Light": 0, "Moderate": 0.05, "Heavy": 0.10, "Very heavy": 0.175 };
const COMMERCIAL_RESTROOM_BAND_COUNT = { "1–2": 2, "3–5": 4, "6–10": 8, "11+": 12 };
const COMMERCIAL_HARD_FLOOR_ADJ = { "0–25%": 0, "26–50%": 0.025, "51–75%": 0.05, "76–100%": 0.10 };
const areaAdj = (n) => (n <= 1 ? 0 : n <= 3 ? 0.05 : 0.10);
const highRestroomThreshold = (s) => (s <= 2500 ? 4 : s <= 5000 ? 6 : s <= 10000 ? 10 : s <= 20000 ? 15 : 25);

// Commercial add-ons live in pricing-model.js (COMMERCIAL_ADDONS) so the
// calculator and the server price them from one catalog, by business type.

function clampOccurrences(n, visitsCount) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 1) return visitsCount;
  return Math.min(Math.round(v), visitsCount);
}

// The per-visit price of a residential add-on for this property. On a
// vacation rental turnover the linen change is $12 per dirty bed, sofa bed,
// futon or trundle, so its price comes from the stored linen count.
function residentialAddonUnitPrice(name, modelInput) {
  const listPrice = RESIDENTIAL_ADDON_CATALOG[name];
  if (listPrice == null) return null;
  if (!MODEL.isTurnover(modelInput)) return listPrice;
  if (MODEL.TURNOVER_INCLUDED_ADDONS.includes(name)) return null;
  if (name === MODEL.TURNOVER_LINEN_ADDON) return MODEL.turnoverLinenUnitPrice(modelInput);
  return listPrice;
}

function resolveResidentialAddon(name, occurrences, visitsCount, modelInput) {
  if (RESIDENTIAL_ADDON_CATALOG[name] == null) throw new PricingError(`Unknown add-on: ${name}`);
  const unitPrice = residentialAddonUnitPrice(name, modelInput);
  if (unitPrice == null) {
    throw new PricingError(name === MODEL.TURNOVER_LINEN_ADDON
      ? 'Please enter how many beds, sofa beds, futons and trundles need a linen change.'
      : `"${name}" is already included in a vacation rental turnover.`);
  }
  const occ = clampOccurrences(occurrences, visitsCount);
  return { name, unitPrice, occurrences: occ, total: unitPrice * occ };
}

function resolveCommercialAddon(name, occurrences, visitsCount, modelInput) {
  if (!Object.prototype.hasOwnProperty.call(MODEL.COMMERCIAL_ADDONS, name)) throw new PricingError(`Unknown add-on: ${name}`);
  const unitPrice = MODEL.commercialAddonUnitPrice(name, modelInput);
  if (unitPrice == null) throw new PricingError(`"${name}" isn't offered for a ${modelInput.propertyType} property.`);
  const occ = clampOccurrences(occurrences, visitsCount);
  return { name, unitPrice, occurrences: occ, total: unitPrice * occ };
}

async function getResidentialSizeTier(sql, sqft) {
  const rows = await sql`
    select max_sqft, essential, preferred, premium
    from pricing_tiers where page = 'residential' and unavailable = false order by band_order
  `;
  const band = rows.find(r => sqft <= r.max_sqft);
  if (!band) return null;
  return { Essential: Number(band.essential), Preferred: Number(band.preferred), Premium: Number(band.premium) };
}


// The engine's factor tables are the schema: a value either exists as a key
// or the booking is rejected. Keeps the server from silently scoring an
// unknown value as zero, which would quietly undercharge.
function reqEnum(value, table, label) {
  if (!(value in table)) throw new PricingError(`Invalid ${label}.`);
  return value;
}

function reqCount(value, label) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100) throw new PricingError(`Invalid ${label}.`);
  return n;
}

function requireTier(tier) {
  if (!['Essential', 'Preferred', 'Premium'].includes(tier)) throw new PricingError('Invalid service tier.');
}

// Computes the full, authoritative price breakdown for a booking from raw
// selections only. `isFirstTime` must come from the server's own DB check,
// never from the client.
// opts.now fixes the clock for tests only; it is never read from the request.
export async function computeBookingPricing(sql, input, isFirstTime, opts) {
  const { page, tier, booking, months, frequency, addons, extraAddons } = input;
  requireTier(tier);
  if (booking !== 'One-time' && booking !== 'Monthly') throw new PricingError('Invalid billing type.');
  const monthsVal = booking === 'Monthly' ? Number(months) : 1;
  if (booking === 'Monthly' && !VALID_MONTHS.includes(monthsVal)) throw new PricingError('Invalid number of months.');
  if (page === 'commercial' && booking === 'Monthly' && !MODEL.COMMERCIAL_VALID_MONTHS.includes(monthsVal)) {
    throw new PricingError('Invalid number of months.');
  }

  let modelInput, visitsCount, scopeVal;
  // Visits the booking's price pays for. Plans are priced on 52 weeks a year
  // (see billedVisitsForBooking in pricing-model.js).
  let billedVisits;

  if (page === 'residential') {
    const sqft = Number(input.sqft);
    if (!Number.isFinite(sqft) || sqft <= 0) throw new PricingError('Invalid property size.');
    // frequency is meaningless for a one-time visit (visitsCount is forced
    // to 1 below regardless of it) — same carve-out as the required-field
    // check in functions/api/bookings.js.
    if (booking !== 'One-time' && !(frequency in RESIDENTIAL_FREQ_ADJ)) throw new PricingError('Invalid cleaning frequency.');
    // pricing_tiers is consulted only for serviceability: the top band is
    // flagged unavailable so oversized homes are quoted by hand rather than
    // by the engine. The band's dollar amounts are ignored.
    const serviceable = await getResidentialSizeTier(sql, sqft);
    if (!serviceable) throw new PricingError('This property size is priced individually — please request a quote instead.');

    // Property use: a missing value is an ordinary home, so bookings from
    // before this field existed price exactly as they did.
    const propertyUse = (input.propertyUse == null || input.propertyUse === '')
      ? 'Home' : reqEnum(input.propertyUse, MODEL.RES_USES, 'property use');
    const turnover = MODEL.RES_USES[propertyUse] === 'turnover';
    // A turnover ignores condition, last cleaned and occupancy (see
    // TURNOVER_FACTOR_KEYS) and the calculator hides them, so an empty value
    // falls back to the table's first key instead of rejecting the booking.
    // A value that is sent must still be a real key.
    const resEnum = (value, table, label) =>
      (turnover && (value == null || value === '')) ? Object.keys(table)[0] : reqEnum(value, table, label);

    modelInput = {
      sqft,
      propertyUse,
      bedrooms:    reqCount(input.bedrooms, 'bedrooms'),
      fullBaths:   reqCount(input.fullBaths, 'full bathrooms'),
      halfBaths:   reqCount(input.halfBaths, 'half bathrooms'),
      kitchens:    reqCount(input.kitchens, 'kitchens'),
      livingAreas: reqCount(input.livingAreas, 'living areas'),
      pets:        reqEnum(input.pets, MODEL.RES_FACTORS.pets, 'pets'),
      condition:   resEnum(input.condition, MODEL.RES_FACTORS.condition, 'condition'),
      lastCleaned: resEnum(input.lastCleaned, MODEL.RES_FACTORS.lastCleaned, 'last cleaned'),
      levels:      reqEnum(input.levels, MODEL.RES_FACTORS.levels, 'levels'),
      occupancy:   resEnum(input.occupancy, MODEL.RES_FACTORS.occupancy, 'occupancy'),
    };
    // Dirty linen count, turnovers only; checked when the linen add-on is priced.
    if (turnover && input.linens != null && input.linens !== '') {
      const n = Number(input.linens);
      if (!Number.isInteger(n) || n < 0 || n > MODEL.MAX_LINENS) throw new PricingError('Invalid linen count.');
      modelInput.linens = n;
    }

    // Every residential frequency is weekly (RESIDENTIAL_FREQ_ADJ).
    const visitsPerWeek = parseInt(frequency, 10) || 1;
    visitsCount = booking === 'One-time' ? 1 : MODEL.scheduledVisits(monthsVal, visitsPerWeek);
    billedVisits = booking === 'One-time' ? 1 : MODEL.billedVisitsForBooking('residential', monthsVal, visitsPerWeek);
    scopeVal = null;
  } else if (page === 'commercial') {
    const sqft = Number(input.sqft);
    const areas = Number(input.areas);
    if (!Number.isFinite(sqft) || sqft <= 0) throw new PricingError('Invalid property size.');
    if (MODEL.commercialNeedsSpecialPricing(sqft)) throw new PricingError('Sites over 5,000 sq ft get special pricing. Please request a custom quote instead.');
    if (!Number.isFinite(areas) || areas < 0) throw new PricingError('Invalid service area count.');
    // Same one-time carve-out as the residential branch above.
    if (booking !== 'One-time' && !(frequency in COMMERCIAL_FREQ_ADJ)) throw new PricingError('Invalid cleaning frequency.');

    const restrooms = reqCount(input.restrooms, 'restrooms');
    modelInput = {
      sqft,
      restrooms,
      breakRooms: reqCount(input.breakRooms, 'break rooms'),
      offices:    reqCount(input.offices, 'offices'),
      entrances:  reqCount(input.entrances, 'entrances'),
      propertyType: reqEnum(input.propertyType, MODEL.COM_FACTORS.propertyType, 'property type'),
      occupancy:    reqEnum(input.occupancy, MODEL.COM_FACTORS.occupancy, 'occupancy'),
      hardFloorPct: reqEnum(input.hardFloorPct, MODEL.COM_FACTORS.hardFloorPct, 'hard floor percentage'),
      afterHours:   reqEnum(input.afterHours, MODEL.COM_FACTORS.afterHours, 'service window'),
    };

    const visitsPerWeek = parseInt(frequency, 10) || 1;
    // The per-visit rate depends on visits per week; a one-time visit is
    // priced as weekly. Must match the calculator's facilityInput exactly.
    modelInput.visitsPerWeek = booking === 'One-time' ? 1 : visitsPerWeek;
    visitsCount = booking === 'One-time' ? 1 : MODEL.scheduledVisits(monthsVal, visitsPerWeek);
    billedVisits = booking === 'One-time' ? 1 : MODEL.billedVisitsForBooking('commercial', monthsVal, visitsPerWeek);
    modelInput.areas = areas;
    scopeVal = { sqft, restrooms, areas };
  } else {
    throw new PricingError('Invalid page.');
  }

  // One engine, shared with the browser. est.price is the One-Time/Standard
  // Service Price — already positioned against the cost floor and the market
  // reference — and every recurring discount comes off it.
  const est = MODEL.quote(page, modelInput, tier, { now: opts && opts.now });
  const standardPrice = est.price;

  // recurringPerVisit applies the ladder AND the cost-floor clamp, so the
  // customer is charged exactly the number the calculator showed them. The
  // clamp means the delivered discount can be smaller than the nominal
  // percentage; appliedDiscountPct reports what was actually given.
  const afterBooking = MODEL.recurringPerVisit(est, booking, monthsVal);
  const monthlyDiscountPct = MODEL.appliedDiscountPct(est, booking, monthsVal);

  const resolveAddon = page === 'residential'
    ? (name, occ) => resolveResidentialAddon(name, occ, visitsCount, modelInput)
    : (name, occ) => resolveCommercialAddon(name, occ, visitsCount, modelInput);

  if (billedVisits == null) billedVisits = visitsCount;
  // An add-on booked for every visit recurs with the visits, so it is billed
  // for the same number of visits as the plan.
  const resolvedAddons = (Array.isArray(addons) ? addons : []).map(a => {
    const r = resolveAddon(a.name, a.occurrences);
    if (visitsCount > 1 && r.occurrences >= visitsCount) {
      r.everyVisit = true;
      r.total = r.unitPrice * billedVisits;
    }
    return r;
  });
  const addonsTotalAmount = resolvedAddons.reduce((s, a) => s + a.total, 0);

  const purchasedNames = new Set(resolvedAddons.map(a => a.name));
  const resolvedExtraAddons = (Array.isArray(extraAddons) ? extraAddons : []).map(e => {
    if (purchasedNames.has(e.name)) {
      throw new PricingError(`"${e.name}" was already part of your purchase — use the paid add-ons list instead.`);
    }
    return resolveAddon(e.name, 1);
  });
  const extraAddonsTotal = resolvedExtraAddons.reduce((s, a) => s + a.total, 0);

  // The first-time-customer discount applies to every booking type,
  // including One-time — eligibility is based on the service address never
  // having been serviced before (see isFirstTime's caller), not on which
  // plan was picked. Never applies to add-ons.
  //
  // It ADDS to the plan discount rather than compounding on top of it: the
  // plan's percentage (monthlyDiscountPct, floor-aware — see
  // recurringPerVisit/appliedDiscountPct above) and the flat 10% first-time
  // percentage are summed into one combined percentage, which comes off the
  // Standard Service Price exactly once. This must match book.html's
  // computeTotals() exactly — that page shows the customer the price this
  // function then charges.
  //
  // Commercial is different: one 10% off the FIRST MONTH only (the intro
  // offer, or a first-time customer; never both), on top of the plan
  // discount, on every plan including 6- and 12-month terms. Every later
  // visit is charged the plan price (see commercialFirstMonth in
  // pricing-model.js). perVisit is then the plan price, and the first
  // month's discount is its own dollar amount, firstMonthDiscount.
  const isCommercial = page === 'commercial';
  const firstMonth = isCommercial
    ? MODEL.commercialFirstMonth(est, booking, monthsVal, modelInput.visitsPerWeek, { firstTime: !!isFirstTime, now: opts && opts.now })
    : null;
  const firstMonthDiscount = firstMonth ? firstMonth.total : 0;
  const firstTimeDiscountPct = !isCommercial && isFirstTime ? 0.10 : 0;
  const combinedDiscountPct = monthlyDiscountPct + firstTimeDiscountPct;
  const perVisit = standardPrice * (1 - combinedDiscountPct);
  const plannedSubtotal = perVisit * billedVisits + addonsTotalAmount - firstMonthDiscount;
  const subtotal = plannedSubtotal + extraAddonsTotal;
  const grossTotal = standardPrice * billedVisits + addonsTotalAmount;
  const taxRate = taxRateFor(page);
  const tax = subtotal * taxRate;
  const finalTotal = subtotal + tax;

  return {
    tier, visitsCount, billedVisits, perVisit, standardPrice, addonsTotalAmount,
    // Commercial: the first month's 10% (pre-tax dollars), how many visits it
    // covers and why it applies ('intro' or 'first-time'). Zero otherwise.
    firstMonthDiscount, firstMonthVisits: firstMonth ? firstMonth.visits : 0,
    firstMonthPerVisit: firstMonth ? firstMonth.perVisit : 0, firstMonthReason: firstMonth ? firstMonth.reason : null,
    // Per-visit plan price without the first-time 10%, which a no-contract
    // plan gives on its first bill only (see subscription-billing.js).
    planPerVisit: afterBooking,
    // Commercial intro offer: the regular price it is measured against.
    regularPrice: est.regularPrice, introApplied: est.introApplied, introEndsOn: est.introEndsOn,
    // Kept for callers that persist after_frequency_price; it has always
    // stored the One-Time/Standard Service Price, which is now est.price.
    afterFrequency: standardPrice,
    costFloor: est.costFloor, estimatedHours: est.hours, monthlyDiscountPct,
    propertyUse: page === 'residential' ? modelInput.propertyUse : undefined,
    linens: page === 'residential' && modelInput.linens != null ? modelInput.linens : undefined,
    resolvedAddons, resolvedExtraAddons, extraAddonsTotal,
    grossTotal, taxRate, tax, finalTotal,
  };
}

// Used by functions/api/bookings/[id]/addons.js to price an add-on added to
// an already-existing booking, from that booking's stored pricing_input.
export function resolveSingleAddonPrice(page, name, pricingInput, visitsCount) {
  if (page === 'residential') {
    return residentialAddonUnitPrice(name, pricingInput || {});
  }
  const input = pricingInput || {};
  const restrooms = Number.isFinite(Number(input.restrooms)) && input.restrooms !== '' && input.restrooms != null
    ? Number(input.restrooms)
    : COMMERCIAL_RESTROOM_BAND_COUNT[input.restroomBand];
  const scope = { ...input, sqft: Number(input.sqft), restrooms, areas: Number(input.areas) };
  if (!Number.isFinite(scope.sqft) || !Number.isFinite(scope.restrooms) || !Number.isFinite(scope.areas)) return null;
  return MODEL.commercialAddonUnitPrice(name, scope);
}
