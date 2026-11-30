// pricing-model.js
// ---------------------------------------------------------------------------
// Gulf ProClean's pricing engine, shared by the residential and commercial
// quote calculators. Loaded as a plain script before the JSX modules, so it
// publishes onto window.
//
// HOW A PRICE IS BUILT
//   1. Estimate crew-hours from rooms + floor area.
//   2. Apply the service tier multiplier (Essential / Preferred / Premium).
//   3. Apply condition/complexity factors (pets, buildup, stairs, traffic).
//   4. costFloor  = loaded labor cost / target labor ratio
//        -> the least we can charge and still cover overhead, benefits
//           and target profit. Never price below this.
//   5. marketPrice = market reference for this property x POSITION_FACTOR
//        -> deliberately 5-10% under the local going rate.
//   6. price = max(costFloor, marketPrice)
//        -> undercut the market where we profitably can; hold the line
//           where we can't. `belowFloor` is flagged so the quote can say so
//           instead of silently selling a job at a loss.
//
// This price (`quote().price`) is already the complete, positioned one-time
// standard price. Do not multiply it by anything else downstream — an
// earlier version of the calculator applied a further 30% "one-time
// surcharge" on top of it, which double-counted the market positioning this
// file already does and pushed every price (including every recurring
// discount tier, since those are computed off that inflated number) 10-30%
// above the intended 5-10%-under-market target. Fixed in
// residential-sections.jsx / commercial-sections.jsx — if you're adding a
// new place that displays a price, discount off `quote().price` directly.
// ---------------------------------------------------------------------------

(function (root) {

  // --- (a) COST SIDE -------------------------------------------------------
  // Wages are quoted WITHOUT fringe — fringe is added on top via the burden
  // rates below. The band is the company's stated field-wage range; the
  // per-tier wages sit inside it, because deeper-scope work is assigned to
  // more experienced technicians who sit higher in the band.
  const WAGE_BAND = { min: 18.00, max: 25.00 };

  const TIER_WAGE = {
    Essential: 19.00,   // standard recurring scope
    Preferred: 21.50,   // detail work, trained technicians
    Premium:   23.50,   // deep scope, senior technicians and crew leads
  };
  const BLENDED_WAGE = 21.50;  // used when no tier is specified

  const COST_MODEL = {
    wageBand: WAGE_BAND,
    tierWage: TIER_WAGE,
    blendedWage: BLENDED_WAGE,
    // Fringe / burden, applied on top of the base wage above:
    payrollTaxRate: 0.0910,   // FICA 7.65% + FUTA/SUTA ~1.45%
    workersCompRate: 0.0500,  // non-construction janitorial class, FL
    benefitsRate: 0.0800,     // PTO accrual, bonus pool, equipment, uniforms
    targetLaborRatio: 0.40,   // labor as a share of revenue. The remaining 60%
                              // covers supplies, vehicle/fuel, insurance,
                              // admin, marketing, and profit. Lower this
                              // number to price higher / bank more margin.
    minimumVisit: 129,        // no visit is worth dispatching a crew below this
    commercialMinimumVisit: 150, // commercial visits: travel, after-hours access
                              // and set-up make anything under this a loss

    // A recurring maintenance visit genuinely takes less time than the
    // first/one-time clean of the same home: there is two weeks of buildup to
    // remove, not two months, and the crew already knows the property. The
    // hours model above estimates a ONE-TIME clean, so costing a recurring
    // visit at those hours overstates its cost by roughly a third.
    //
    // That overstatement was not academic. It pushed the recurring cost floor
    // above the market price on essentially every property, which pinned the
    // price at the floor, which clamped every subscription discount to zero --
    // the site advertised up to 20% off and delivered 0.0%.
    //
    // This is not a margin concession. The floor still targets the same
    // targetLaborRatio; it simply computes it from the hours a recurring
    // visit actually takes. Raise toward 1.0 if maintenance visits are not
    // in fact lighter than a first clean.
    recurringHoursFactor: 0.70,
  };

  // Total burden multiplier — 1.221 at the rates above, i.e. every $1.00 of
  // wage costs $1.22 fully loaded.
  function burdenMultiplier(m = COST_MODEL) {
    return 1 + m.payrollTaxRate + m.workersCompRate + m.benefitsRate;
  }

  // Fully loaded cost of one crew-hour at the given tier.
  //   Essential $19.00 -> $23.20    Preferred $21.50 -> $26.25
  //   Premium   $23.50 -> $28.69    blended   $21.50 -> $26.25
  function loadedHourlyCost(tier, m = COST_MODEL) {
    const wage = (tier && m.tierWage[tier]) || m.blendedWage;
    return wage * burdenMultiplier(m);
  }

  // --- (b) MARKET SIDE -----------------------------------------------------
  // What the market charges for a ONE-TIME standard clean, as a linear
  // function of rooms.
  //
  // ANCHOR 1 — Catalina Cleaning, same corridor (Pensacola-PCB), a real
  // competitor's published starting prices for an apartment under 700 sq ft:
  //     recurring $130 · standard $200 · deep $270 · move-in/out $307
  // The coefficients below reproduce ~$194 for a 1BR/1BA/700 sq ft unit,
  // matching that $200 anchor, and scale to ~$310 for a 3BR/2BA/1,800 sq ft
  // home. This is the anchor these coefficients are actually fit to.
  //
  // ANCHOR 2 — Two Maids (national franchise; the figures given were from
  // their Lawrenceville, GA location's rate card, not a Panhandle location),
  // "Premium" tier: weekly $178, biweekly $194, monthly $233, one-time $570,
  // move-in/out $578. NOT used to fit the coefficients above, for two
  // reasons that both need resolving before it can be:
  //   1. No property size came with these figures. The $178-233 recurring
  //      spread and the $570-578 one-time/move-out spread are internally
  //      consistent with SOME single home, but which one is unknown.
  //   2. Two Maids prices a first/one-time visit as their Deep Cleaning
  //      package (thorough, vertical-surfaces-included scope per their
  //      welcome packet) while recurring "Premium" visits are lighter
  //      maintenance scope on the SAME home. That's a genuine difference in
  //      what's being cleaned, not just a price policy — so $570 one-time
  //      vs. $194 biweekly recurring is not "the same job, discounted," the
  //      way this file's ONE_TIME vs. recurring split assumes. Comparing it
  //      to this model's numbers requires deciding which of our tiers each
  //      Two Maids figure actually corresponds to, and that's a judgment
  //      call, not a lookup.
  // Two Maids' own instant-quote tool will give a number tied to a specific
  // address and room count, which is what's actually needed to use this as
  // a second calibration anchor rather than a single self-consistent
  // reference floating with no size attached.
  //
  // NOTE THIS OVERTURNED AN EARLIER ASSUMPTION: national benchmarks put a
  // 2,000 sq ft 3/2 at $135-180, which would have had us pricing far too low
  // here. The Emerald Coast is a premium market — a sub-700 sq ft apartment
  // going for $200 one-time is well above the national norm. Do not
  // re-calibrate this table against national data again.
  const MARKET_REFERENCE = {
    residential: { base: 115, perBedroom: 32, perFullBath: 38, perHalfBath: 16, perSqft: 0.013 },
    // Commercial is quoted per sq ft, and the per-visit rate falls as visits
    // per week rise (each visit removes less buildup). These are the market
    // reference rates for a standard office at the Essential tier; after
    // POSITION_FACTOR they land at the regular prices below. See
    // COMMERCIAL_RATE_PER_SQFT for the bands and the sources.
    commercial:  { perSqftByFrequency: null }, // filled in from COMMERCIAL_RATE_PER_SQFT
  };

  // COMMERCIAL PER-VISIT RATES, by visits per week. Regular price per sq ft
  // (Essential, standard office) = reference x POSITION_FACTOR:
  //   weekly or less  0.13   -> $0.120 / sq ft
  //   2-3 a week      0.0865 -> $0.080 / sq ft
  //   4+ a week       0.065  -> $0.060 / sq ft
  // Anchors, read Nov 2026: ISSA (Dec 2025) general office $0.09-0.17/sq ft;
  // Angi office $0.10-0.20; Housecall Pro (Nov 2026) $0.10-0.20 per visit for
  // recurring service; Cynsational Clean, Pensacola (Feb 2025) $0.11-0.25.
  // Multi-visit contracts run well below the weekly rate per visit (Yellow
  // Bird, Florida, Jul 2026: 2,500 sq ft at 2x/week ~$0.04-0.05 a visit), so
  // the 2-3x and 4x+ steps are our own estimate between those points. The
  // cost floor in quote() keeps any of these from pricing a visit at a loss.
  const COMMERCIAL_RATE_PER_SQFT = [
    { maxVisitsPerWeek: 1,        label: "Weekly or less", ref: 0.13 },
    { maxVisitsPerWeek: 3,        label: "2–3 visits a week", ref: 0.0865 },
    { maxVisitsPerWeek: Infinity, label: "4+ visits a week", ref: 0.065 },
  ];
  MARKET_REFERENCE.commercial.perSqftByFrequency = COMMERCIAL_RATE_PER_SQFT;

  function commercialRateBand(visitsPerWeek) {
    const v = Number(visitsPerWeek) >= 1 ? Number(visitsPerWeek) : 1;
    return COMMERCIAL_RATE_PER_SQFT.find(b => v <= b.maxVisitsPerWeek);
  }

  // Property type moves the PRICE, not only the hours: a clinic or a
  // restaurant is billed above an office of the same size across the market
  // (ISSA: medical $0.14-0.29/sq ft vs office $0.09-0.17). Same percentages as
  // the labor factor in COM_FACTORS.propertyType.
  // (Defined below COM_FACTORS; read through commercialTypeAdj.)

  // LIMITED-TIME INTRO OFFER (commercial). A real offer with a real end: a
  // commercial booking made through endsOn (end of day, US Central) gets
  // INTRO_PCT off its FIRST MONTH only, on every plan including 6- and
  // 12-month terms. From the second month on, the plan discount
  // (monthlyDiscountFor) is the only discount. A first-time commercial
  // customer gets the same 10% off the first month after the offer ends; the
  // two never stack. See commercialFirstMonth below. After endsOn the engine
  // stops applying the offer on its own; nothing has to be switched off.
  const COMMERCIAL_INTRO = {
    pct: 0.10,
    endsOn: "2027-01-31",
    endsAtMs: Date.UTC(2027, 1, 1, 6, 0, 0),   // Feb 1 2027 00:00 CST
    label: "Intro offer",
  };

  function commercialIntroActive(now) {
    const t = now == null ? Date.now() : (now instanceof Date ? now.getTime() : Number(now));
    return Number.isFinite(t) && t < COMMERCIAL_INTRO.endsAtMs;
  }

  // VACATION RENTAL TURNOVER — what Panama City Beach cleaners charge for a
  // guest turnover (check-out to check-in). Changing dirty linens is a
  // separate $12-per-piece add-on (see TURNOVER_LINEN_ADDON). A turnover is lighter, faster and far more frequent than a full
  // house clean, and the market prices it that way. Anchors, read Nov 2026:
  //   - Surge, "How to Pick an Airbnb Cleaner in Panama City Beach" (Aug 2026):
  //     2BR $100-160, 3BR $140-200, 4+BR $180-280 per standard turnover.
  //   - The Short Term Shop, PCB expense breakdown (Apr 2026): 1-2BR condo
  //     $100-150, 3BR home $150-200, 4-5BR $200-300 per turnover.
  //   - Beachbreak Condo Cleaning price list: 2BR condo $175, 3BR condo $225,
  //     3BR house $300.
  // The coefficients put a 3BR/2BA/1,000 sq ft unit at ~$210 local going rate,
  // so after POSITION_FACTOR it lands at $195: competitive with the local
  // range while staying well above the turnover cost floor.
  const TURNOVER_REFERENCE = { base: 77, perBedroom: 21.5, perFullBath: 13, perHalfBath: 6.5, perSqft: 0.043 };
  // A turnover takes less crew time than a full clean of the same home (the
  // same reasoning as recurringHoursFactor).
  const TURNOVER_HOURS_FACTOR = 0.70;
  // Which complexity factors still apply to a turnover. Condition, time since
  // last clean and household size describe a lived-in home, not a rental that
  // is cleaned after every guest, so they are ignored for turnovers.
  const TURNOVER_FACTOR_KEYS = ["pets", "levels"];
  // Property use. "Home" keeps the original residential model unchanged.
  const RES_USES = { "Home": "home", "Vacation rental turnover": "turnover" };
  // Add-ons that a turnover already includes, so they can't be bought on top.
  // None today: dirty linens are charged per piece (below).
  const TURNOVER_INCLUDED_ADDONS = [];
  // On a turnover, "Bed linen change" is a dirty linen change priced per
  // sleeping spot (bed, sofa bed, futon or trundle): $12 x the count the
  // customer enters, charged on each visit it's chosen for.
  const TURNOVER_LINEN_ADDON = "Bed linen change";
  const TURNOVER_LINEN_PRICE = 12;
  const MAX_LINENS = 30;
  function turnoverLinenUnitPrice(input) {
    const n = Number(input && input.linens);
    if (!Number.isInteger(n) || n < 1 || n > MAX_LINENS) return null;
    return TURNOVER_LINEN_PRICE * n;
  }

  function isTurnover(input) {
    return !!input && RES_USES[input.propertyUse] === "turnover";
  }

  function turnoverMarketReference(input) {
    const M = TURNOVER_REFERENCE;
    return M.base +
      (Number(input.bedrooms) || 0) * M.perBedroom +
      (Number(input.fullBaths) || 0) * M.perFullBath +
      (Number(input.halfBaths) || 0) * M.perHalfBath +
      (Number(input.sqft) || 0) * M.perSqft;
  }

  // How far under the market reference we aim to land. 0.925 = 7.5% below,
  // the midpoint of the 5-10% target. Raise toward 0.95 to give up less
  // margin; lower toward 0.90 to compete harder on price.
  const POSITION_FACTOR = 0.925;

  // --- RESIDENTIAL LABOR MODEL --------------------------------------------
  // Crew-hours. A two-person crew clears these in about half the wall-clock
  // time, but cost is driven by crew-hours, so that's what we estimate.
  //
  // KNOWN SIMPLIFICATION: hours are the same for a one-time visit and every
  // recurring visit at a given tier/property — only the PRICE is discounted
  // for recurring plans (see monthlyDiscountFor in the calculators), not the
  // hours. In real operations a maintenance visit to a home that was
  // cleaned two weeks ago genuinely takes less time than a first/one-time
  // visit to the same home; Two Maids' own model reflects exactly this
  // (their one-time visit is priced as a full Deep Clean, recurring visits
  // are a lighter "Premium/Touch-Up" scope). This model doesn't capture that
  // distinction — it's a real gap, not just a documentation note, and it
  // means recurring visits are probably priced somewhat higher here than
  // they need to be relative to one-time. Worth a real pass if recurring
  // quotes start looking uncompetitive against a company like Two Maids.
  const RES_LABOR = {
    setup: 0.40,              // arrival, setup, walkthrough, load-out
    perBedroom: 0.35,
    perFullBath: 0.50,        // bathrooms are the most labor-dense room there is
    perHalfBath: 0.25,
    perKitchen: 0.60,
    perLivingArea: 0.30,      // living, dining, den, office, bonus room
    hoursPer500Sqft: 0.20,    // floor area drives floors, not much else
  };

  const TIER_MULTIPLIER = { Essential: 1.00, Preferred: 1.28, Premium: 1.60 };

  // Additive complexity factors. Summed, then applied as (1 + total).
  const RES_FACTORS = {
    pets:        { "No pets": 0,        "1 pet": 0.05,      "2+ pets": 0.10 },
    condition:   { "Well kept": 0,      "Average": 0.06,    "Needs attention": 0.15 },
    lastCleaned: { "Within a month": 0, "1–3 months": 0.05, "3+ months or never": 0.12 },
    levels:      { "Single story": 0,   "Two stories": 0.05, "Three+ stories": 0.09 },
    occupancy:   { "1–2 people": 0,     "3–4 people": 0.04, "5+ people": 0.08 },
  };

  function residentialHours(input) {
    const L = RES_LABOR;
    const sqft = Number(input.sqft) || 0;
    return L.setup +
      (Number(input.bedrooms) || 0) * L.perBedroom +
      (Number(input.fullBaths) || 0) * L.perFullBath +
      (Number(input.halfBaths) || 0) * L.perHalfBath +
      (Number(input.kitchens) || 0) * L.perKitchen +
      (Number(input.livingAreas) || 0) * L.perLivingArea +
      (sqft / 500) * L.hoursPer500Sqft;
  }

  function factorTotal(table, input) {
    let sum = 0;
    for (const key in table) {
      const chosen = input[key];
      if (chosen && table[key][chosen] != null) sum += table[key][chosen];
    }
    return sum;
  }

  function residentialMarketReference(input) {
    const M = MARKET_REFERENCE.residential;
    return M.base +
      (Number(input.bedrooms) || 0) * M.perBedroom +
      (Number(input.fullBaths) || 0) * M.perFullBath +
      (Number(input.halfBaths) || 0) * M.perHalfBath +
      (Number(input.sqft) || 0) * M.perSqft;
  }

  // --- COMMERCIAL LABOR MODEL ---------------------------------------------
  // No bedrooms. Restrooms, floor area, and the kind of facility do the work.
  const COM_LABOR = {
    setup: 0.50,
    perRestroom: 0.45,
    perBreakRoom: 0.35,
    perOfficeOrRoom: 0.12,     // individual offices / treatment rooms / suites
    perEntrance: 0.15,         // entryway + glass
    hoursPer1000Sqft: 0.55,    // open floor: vacuum, mop, trash, surfaces
  };

  const COM_FACTORS = {
    propertyType: { "Standard office": 0, "Retail / high traffic": 0.10, "Medical": 0.25, "Restaurant": 0.30 },
    occupancy:    { "Light": 0, "Moderate": 0.05, "Heavy": 0.10, "Very heavy": 0.175 },
    hardFloorPct: { "0–25%": 0, "26–50%": 0.025, "51–75%": 0.05, "76–100%": 0.10 },
    afterHours:   { "During business hours": 0, "After close": 0.05, "Overnight": 0.08 },
  };

  function commercialHours(input) {
    const L = COM_LABOR;
    const sqft = Number(input.sqft) || 0;
    return L.setup +
      (Number(input.restrooms) || 0) * L.perRestroom +
      (Number(input.breakRooms) || 0) * L.perBreakRoom +
      (Number(input.offices) || 0) * L.perOfficeOrRoom +
      (Number(input.entrances) || 0) * L.perEntrance +
      (sqft / 1000) * L.hoursPer1000Sqft;
  }

  function commercialTypeAdj(input) {
    const adj = COM_FACTORS.propertyType[input && input.propertyType];
    return adj == null ? 0 : adj;
  }

  // Regular market reference for one visit: sq ft x the rate for how often we
  // come, raised for the kind of property. A missing visitsPerWeek is a
  // weekly (or one-time) visit.
  function commercialMarketReference(input) {
    const band = commercialRateBand(input && input.visitsPerWeek);
    return (Number(input.sqft) || 0) * band.ref * (1 + commercialTypeAdj(input));
  }

  // --- THE ENGINE ----------------------------------------------------------
  // ---------------------------------------------------------------------
  // Recurring billing ladder.
  //
  // This lives here, not in the calculators, because it used to live in three
  // places at once: both calculators and functions/_lib/pricing.js. They drifted
  // -- the calculators moved to one ladder while the server kept charging on
  // another -- so the price a customer was shown and the price Stripe took were
  // different numbers. One definition, read by everything, makes that
  // structurally impossible rather than a thing to remember.
  const VALID_MONTHS = [0.5, 1, 6, 12];
  // Commercial offers the same plans as residential: no-contract biweekly or
  // monthly, or a 6- or 12-month term (26 or 52 weeks from the start date the
  // client requests, billed monthly).
  const COMMERCIAL_VALID_MONTHS = [0.5, 1, 6, 12];
  // Weeks in a 6- or 12-month term.
  const TERM_WEEKS = { 6: 26, 12: 52 };

  // A year has 52 weeks, so a month averages 52 / 12 = 4.33 weeks. Plans are
  // priced on that, not on a flat 4 weeks (which billed a weekly client 48
  // visits a year for 52 cleaned). Every-2-weeks billing is exact already
  // (26 bills x 2 weeks = 52).
  const WEEKS_PER_MONTH = 52 / 12;

  // Visits one plan bill pays for, residential or commercial: every 2 weeks
  // bills 2 weeks of visits; every monthly bill (the no-contract monthly plan
  // and the 6- and 12-month plans, which bill monthly) pays for 52/12 weeks.
  // `page` is kept for callers; both pages bill the same way.
  function billedVisitsPerCycle(page, months, visitsPerWeek) {
    const v = Number(visitsPerWeek) > 0 ? Number(visitsPerWeek) : 1;
    if (Number(months) === 0.5) return v * 2;
    return v * WEEKS_PER_MONTH;
  }

  // Visits scheduled at booking. A no-contract plan schedules its first
  // stretch (2 weeks, or 4 weeks for monthly) and renews from there. A 6- or
  // 12-month plan schedules the whole term: 26 or 52 weeks of visits.
  function scheduledVisits(months, visitsPerWeek) {
    const v = Number(visitsPerWeek) > 0 ? Number(visitsPerWeek) : 1;
    const m = Number(months);
    if (m === 0.5) return v * 2;
    if (m === 1) return v * 4;
    return v * (TERM_WEEKS[m] || Math.round(m * WEEKS_PER_MONTH));
  }

  // Visits the booking's own price pays for: one bill on a no-contract plan,
  // the whole term on a 6- or 12-month plan.
  function billedVisitsForBooking(page, months, visitsPerWeek) {
    const m = Number(months);
    return (m === 0.5 || m === 1) ? billedVisitsPerCycle(page, m, visitsPerWeek) : scheduledVisits(m, visitsPerWeek);
  }

  function monthlyDiscountFor(m) {
    return m >= 12 ? 0.15      // 12-month commitment
         : m >= 6  ? 0.10      // 6-month commitment
         : m >= 1  ? 0.07      // monthly, no commitment
                   : 0.05;     // biweekly, no commitment
  }

  // The per-visit price actually charged for a plan. A recurring discount is a
  // margin decision, not a licence to sell below cost, so the discounted price
  // is clamped at the cost floor -- which means the customer can receive less
  // than the nominal percentage. appliedDiscountPct below reports what they
  // really got, so nothing displayed overstates the discount.
  function recurringPerVisit(est, booking, months) {
    if (!est) return 0;
    if (booking === "One-time") return est.price;
    const nominal = est.price * (1 - monthlyDiscountFor(months));
    // Clamp against the RECURRING floor. Using the one-time floor here was
    // the bug that made every advertised subscription discount deliver ~0%.
    const floor = est.recurringCostFloor != null ? est.recurringCostFloor : est.costFloor;
    const clamped = Math.max(nominal, floor);

    // HARD INVARIANT: a recurring plan can never cost more per visit than the
    // one-time standard price. It is a discount; the word has a meaning.
    //
    // Without this, price and costFloor disagreed on rounding -- price is
    // rounded to the nearest $5, the floor is not -- so a floor of $315.90
    // against a rounded price of $315 pushed the "7% off" monthly plan ABOVE
    // the standard price. The summary then showed a Total of $1,260 and a
    // Final price of $1,264, with the discount row hidden because the
    // discount had gone negative.
    return Math.min(clamped, est.price);
  }

  function appliedDiscountPct(est, booking, months) {
    if (!est || !est.price) return 0;
    return Math.max(0, est.price - recurringPerVisit(est, booking, months)) / est.price;
  }

  // COMMERCIAL FIRST-MONTH 10%. One 10% off the first month of a commercial
  // booking, for the intro offer (booked through COMMERCIAL_INTRO.endsOn) or
  // a first-time customer; the two never stack. It comes off on top of the
  // plan discount for the first month only, on every plan including 6- and
  // 12-month terms. From the second month on the plan discount is the only
  // discount. The first month is the first bill's visits: a monthly bill
  // (52/12 weeks of visits) on monthly, 6- and 12-month plans, the first
  // 2-week bill on the every-2-weeks plan, and the visit itself on a
  // one-time booking. Like the intro price before it, it never takes a
  // visit below the cost floor or the commercial minimum.
  // Commercial sites over this size get special pricing: no automatic price,
  // a custom quote instead. Up to and including it is priced as usual.
  const COMMERCIAL_SPECIAL_PRICING_SQFT = 5000;
  function commercialNeedsSpecialPricing(sqft) { return Number(sqft) > COMMERCIAL_SPECIAL_PRICING_SQFT; }
  // STARTING RATES for those sites (custom quotes). Essential tier, per sq ft
  // per visit, by business type and visits per week: weekly or less, 2-3 a
  // week, 4+ a week. Over 10,000 sq ft, weekly offices and retail step down.
  // Owner-approved Nov 30 2026 for quotes and the website. Sources read Nov
  // 2026: ISSA, Jobber, HomeGuide, Thumbtack Pensacola; the cost floor is about
  // $0.050-0.070 a sq ft, so the 4+ a week rates go no lower.
  const COMMERCIAL_LARGE_SITE_TYPES = ["Standard office", "Retail / high traffic", "Medical", "Restaurant"];
  const COMMERCIAL_LARGE_SITE_RATES = {
    "Standard office":       { weekly: 0.12, twoToThree: 0.08, fourPlus: 0.06,  weeklyOver10k: 0.11 },
    "Retail / high traffic": { weekly: 0.13, twoToThree: 0.09, fourPlus: 0.07,  weeklyOver10k: 0.12 },
    "Medical":               { weekly: 0.17, twoToThree: 0.11, fourPlus: 0.08 },
    "Restaurant":            { weekly: 0.18, twoToThree: 0.12, fourPlus: 0.085 },
  };
  function commercialLargeSiteRate(type, sqft, visitsPerWeek) {
    const r = COMMERCIAL_LARGE_SITE_RATES[type] || COMMERCIAL_LARGE_SITE_RATES["Standard office"];
    const v = Number(visitsPerWeek) >= 1 ? Number(visitsPerWeek) : 1;
    if (v >= 4) return r.fourPlus;
    if (v >= 2) return r.twoToThree;
    return (Number(sqft) > 10000 && r.weeklyOver10k) ? r.weeklyOver10k : r.weekly;
  }
  // A starting price, not a quote: sq ft x rate x tier, then the monthly
  // figure on the 52-week basis (visits a week x 52 / 12).
  function commercialLargeSiteStart({ type, sqft, visitsPerWeek, tier }) {
    const s = Number(sqft) || 0;
    const v = Number(visitsPerWeek) >= 1 ? Number(visitsPerWeek) : 1;
    const rate = commercialLargeSiteRate(type, s, v) * (TIER_MULTIPLIER[tier] || 1);
    const perVisit = Math.max(s * rate, COST_MODEL.commercialMinimumVisit);
    return { rate, perVisit, monthly: perVisit * v * 52 / 12 };
  }
  const COMMERCIAL_FIRST_MONTH_PCT = 0.10;

  function commercialFirstMonthVisits(booking, months, visitsPerWeek) {
    if (booking === "One-time") return 1;
    return billedVisitsPerCycle("commercial", Number(months), Number(visitsPerWeek) || 1);
  }

  // opts: { firstTime, now }. Returns the dollars off each first-month
  // visit (pre-tax), the visits it covers and the total.
  function commercialFirstMonth(est, booking, months, visitsPerWeek, opts) {
    const o = opts || {};
    const none = { pct: 0, perVisit: 0, visits: 0, total: 0, reason: null };
    if (!est || !est.price) return none;
    const intro = commercialIntroActive(o.now);
    if (!intro && !o.firstTime) return none;
    const planPrice = recurringPerVisit(est, booking, months);
    const floor = booking === "One-time" ? est.costFloor
      : (est.recurringCostFloor != null ? est.recurringCostFloor : est.costFloor);
    const lowest = Math.max(floor, COST_MODEL.commercialMinimumVisit);
    const room = Math.max(0, planPrice - lowest);
    const perVisit = Math.floor(Math.min(est.price * COMMERCIAL_FIRST_MONTH_PCT, room) * 100) / 100;
    if (perVisit <= 0) return none;
    const visits = commercialFirstMonthVisits(booking, months, visitsPerWeek);
    return {
      pct: perVisit / est.price, perVisit, visits,
      total: Math.round(perVisit * visits * 100) / 100,
      reason: intro ? "intro" : "first-time",
    };
  }

  // opts.now (Date or ms) fixes the clock, for tests; defaults to now.
  function quote(side, input, tier, opts) {
    const isRes = side === "residential";
    const turnover = isRes && isTurnover(input);
    const tierMult = TIER_MULTIPLIER[tier] || 1;
    let rawHours, factors;
    if (turnover) {
      rawHours = residentialHours(input) * TURNOVER_HOURS_FACTOR;
      const t = {};
      for (const k of TURNOVER_FACTOR_KEYS) t[k] = RES_FACTORS[k];
      factors = factorTotal(t, input);
    } else {
      rawHours = isRes ? residentialHours(input) : commercialHours(input);
      factors = isRes ? factorTotal(RES_FACTORS, input) : factorTotal(COM_FACTORS, input);
    }

    // Commercial visits at 2+ a week are maintenance visits: far less buildup
    // per visit, so they are costed at the lighter recurring hours (the same
    // recurringHoursFactor residential plans use) and that becomes their floor.
    const comFrequent = !isRes && (Number(input && input.visitsPerWeek) || 1) >= 2;
    const hours = rawHours * tierMult * (1 + factors) * (comFrequent ? COST_MODEL.recurringHoursFactor : 1);
    const hourlyCost = loadedHourlyCost(tier);
    const laborCost = hours * hourlyCost;
    const costFloor = laborCost / COST_MODEL.targetLaborRatio;

    // A turnover's reference never exceeds the full-clean reference for the
    // same home, so a large home with few bedrooms can't price a turnover
    // above a full clean.
    const marketRef = (turnover ? Math.min(turnoverMarketReference(input), residentialMarketReference(input))
      : isRes ? residentialMarketReference(input) : commercialMarketReference(input)) * tierMult;
    const marketPrice = marketRef * POSITION_FACTOR;

    const belowFloor = marketPrice < costFloor;
    const minimumVisit = isRes ? COST_MODEL.minimumVisit : COST_MODEL.commercialMinimumVisit;
    let price = Math.max(costFloor, marketPrice, minimumVisit);
    price = Math.round(price / 5) * 5;   // nearest $5 — quotes should look considered
    const regularPrice = price;

    // Commercial intro offer: whether a booking made now gets it (10% off
    // the first month only; see commercialFirstMonth). It no longer changes
    // the per-visit price.
    const introApplied = !isRes && commercialIntroActive(opts && opts.now);

    const vsMarketPct = marketRef > 0 ? (1 - price / marketRef) : 0;

    return {
      price,
      // regularPrice equals price. introApplied: a commercial booking made now
      // gets the intro offer (10% off its first month). Residential: false.
      regularPrice,
      introApplied,
      introEndsOn: introApplied ? COMMERCIAL_INTRO.endsOn : null,
      hours: Math.round(hours * 100) / 100,
      hourlyCost: Math.round(hourlyCost * 100) / 100,
      laborCost: Math.round(laborCost * 100) / 100,
      costFloor: Math.round(costFloor),
      // The floor that applies to a recurring visit, from that visit's real
      // (lighter) hours. recurringPerVisit clamps against this, not costFloor.
      // A turnover's hours are already the lighter visit, so its recurring
      // floor is its own floor, not reduced a second time.
      recurringCostFloor: Math.round((turnover || comFrequent) ? costFloor : costFloor * COST_MODEL.recurringHoursFactor),
      turnover,
      marketReference: Math.round(marketRef),
      marketPrice: Math.round(marketPrice),
      belowFloor,          // true = market rate would lose money; we held at the floor
      vsMarketPct,         // how far under the market reference we actually landed
      laborRatio: price > 0 ? laborCost / price : 0,
    };
  }

  // ---------------------------------------------------------------------
  // Commercial add-ons, by business type. One catalog for the calculator
  // and the server, so the price shown is the price charged.
  //
  // Rates sit at the low end of published US ranges (Housecall Pro
  // commercial pricing guide, updated Nov 5 2026; Housecall Pro carpet
  // prices, Oct 2 2026; HomeGuide strip & wax and tile & grout guides;
  // WebstaurantStore restaurant cleaning guide, Oct 31 2024):
  //   strip & wax $0.30-1.50/sq ft, floor waxing $0.10-0.40, commercial
  //   carpet $0.10-0.40 ($0.15-0.25 typical), indoor windows $2-10 each,
  //   commercial tile & grout $0.50-2.00, surface disinfection $0.05-0.15,
  //   sidewalks $0.10-0.30, dumpster pads $0.75-1.00, kitchen degreasing
  //   about $100 per hour.
  // Each add-on is priced from the facility scope the quote form already
  // collects. Floor add-ons use the hard-floor or carpet share of the
  // building, not the whole square footage.
  const ALL_COM_TYPES = ["Standard office", "Retail / high traffic", "Medical", "Restaurant"];
  const HARD_FLOOR_SHARE = { "0–25%": 0.125, "26–50%": 0.375, "51–75%": 0.625, "76–100%": 0.875 };
  const COMMERCIAL_ADDONS = {
    "Carpet extraction":                { parts: { carpetSqft: 0.18 }, min: 150, types: ALL_COM_TYPES,
                                          note: "Hot-water extraction of carpeted areas" },
    "Floor strip & wax":                { parts: { hardFloorSqft: 0.35 }, min: 250, types: ["Standard office", "Retail / high traffic", "Medical"],
                                          note: "Strip old finish, 3 to 4 new coats on VCT" },
    "Floor scrub & recoat":             { parts: { hardFloorSqft: 0.18 }, min: 175, types: ["Standard office", "Retail / high traffic", "Medical"],
                                          note: "Machine scrub and 1 to 2 fresh coats" },
    "Interior glass & windows":         { parts: { sqft: 0.04 }, min: 95, types: ALL_COM_TYPES,
                                          note: "Inside of windows, glass doors and partitions" },
    "Exterior window washing":          { parts: { sqft: 0.04 }, min: 125, types: ALL_COM_TYPES,
                                          note: "Ground-floor exterior glass and storefront" },
    "High / low dusting":               { parts: { sqft: 0.04 }, min: 125, types: ALL_COM_TYPES,
                                          note: "Vents, ledges, light fixtures and baseboards" },
    "Restroom deep sanitize":           { parts: { restrooms: 45 }, min: 95, types: ALL_COM_TYPES,
                                          note: "Descale fixtures, scrub floors and partitions" },
    "Trash & dumpster area detail":     { parts: { areas: 95 }, min: 95, types: ALL_COM_TYPES,
                                          note: "Clean and deodorize trash and recycling areas" },
    "Pressure washing — entryways/dumpster pads": { parts: { entrances: 60, areas: 95 }, min: 150, types: ALL_COM_TYPES,
                                          note: "Entry walkways and dumpster pads" },
    "Electrostatic disinfection":       { parts: { sqft: 0.05 }, min: 125, types: ["Standard office", "Retail / high traffic", "Medical"],
                                          note: "EPA-registered disinfectant on all touch surfaces" },
    "Exam room touch-point disinfection": { parts: { offices: 12 }, min: 95, types: ["Medical"],
                                          note: "Exam tables, chairs, counters and handles, per room" },
    "Kitchen equipment degreasing":     { parts: { areas: 250 }, min: 250, types: ["Restaurant"],
                                          note: "Degrease kitchen floors, walls and equipment exteriors" },
    "Hood exterior & filter wipe-down": { parts: { areas: 95 }, min: 95, types: ["Restaurant"],
                                          note: "Hood exterior and filters only, not duct cleaning" },
    "Tile & grout scrub":               { parts: { areas: 175, restrooms: 45 }, min: 195, types: ["Restaurant", "Medical"],
                                          note: "Machine scrub of kitchen and restroom tile and grout" },
    "Post-construction cleanup":        { parts: { sqft: 0.25 }, min: 750, types: ALL_COM_TYPES,
                                          note: "Dust, debris and residue after a build-out" },
  };

  // What a regular visit covers for each business type. The property type
  // percentage in COM_FACTORS.propertyType pays for the extra scope.
  const COMMERCIAL_INCLUDED = {
    "Standard office": ["Trash and recycling out", "Restrooms cleaned and restocked", "Break room and kitchenette wiped down", "Desks and touch points dusted and wiped", "Carpets vacuumed, hard floors mopped"],
    "Retail / high traffic": ["Sales floor vacuumed and mopped", "Entry glass and doors cleaned", "Fitting rooms and checkout counters wiped", "Restrooms cleaned and restocked", "Trash and recycling out"],
    "Medical": ["Exam rooms and waiting room touch points disinfected", "Restrooms disinfected and restocked", "Floors vacuumed and mopped with disinfectant", "Regular trash out (no sharps or medical waste)", "Front desk and break room wiped down"],
    "Restaurant": ["Dining tables, chairs and booths wiped", "Restrooms cleaned and restocked", "Front-of-house floors swept and mopped", "Kitchen floors swept and mopped", "Trash and recycling out"],
  };

  function commercialAddonScope(input) {
    const sqft = Number(input && input.sqft) || 0;
    const share = HARD_FLOOR_SHARE[input && input.hardFloorPct];
    const hard = share == null ? 0.5 : share;
    return {
      sqft,
      hardFloorSqft: sqft * hard,
      carpetSqft: sqft * (1 - hard),
      restrooms: Number(input && input.restrooms) || 0,
      areas: Number(input && input.areas) || 0,
      entrances: Number(input && input.entrances) || 0,
      offices: Number(input && input.offices) || 0,
    };
  }

  // Add-on names offered for a business type, in catalog order.
  function commercialAddonsFor(propertyType) {
    return Object.keys(COMMERCIAL_ADDONS).filter(n => COMMERCIAL_ADDONS[n].types.includes(propertyType));
  }

  // Price of one occurrence of an add-on for this facility, or null when the
  // add-on doesn't exist or isn't offered for the facility's business type.
  function commercialAddonUnitPrice(name, input) {
    const spec = Object.prototype.hasOwnProperty.call(COMMERCIAL_ADDONS, name) ? COMMERCIAL_ADDONS[name] : null;
    if (!spec) return null;
    if (input && input.propertyType && !spec.types.includes(input.propertyType)) return null;
    const scope = commercialAddonScope(input);
    let raw = 0;
    for (const [unit, rate] of Object.entries(spec.parts)) raw += rate * (scope[unit] || 0);
    return Math.round(Math.max(raw, spec.min));
  }

  root.GPC_PRICING = {
    COST_MODEL, MARKET_REFERENCE, POSITION_FACTOR, WAGE_BAND, TIER_WAGE,
    RES_LABOR, COM_LABOR, TIER_MULTIPLIER, RES_FACTORS, COM_FACTORS,
    burdenMultiplier, loadedHourlyCost, quote,
    VALID_MONTHS, monthlyDiscountFor, recurringPerVisit, appliedDiscountPct,
    TURNOVER_REFERENCE, TURNOVER_HOURS_FACTOR, TURNOVER_FACTOR_KEYS, RES_USES,
    TURNOVER_INCLUDED_ADDONS, isTurnover,
    TURNOVER_LINEN_ADDON, TURNOVER_LINEN_PRICE, MAX_LINENS, turnoverLinenUnitPrice,
    COMMERCIAL_RATE_PER_SQFT, commercialRateBand, COMMERCIAL_INTRO, commercialIntroActive,
    COMMERCIAL_FIRST_MONTH_PCT, commercialFirstMonth, commercialFirstMonthVisits,
    COMMERCIAL_SPECIAL_PRICING_SQFT, commercialNeedsSpecialPricing, COMMERCIAL_LARGE_SITE_TYPES, COMMERCIAL_LARGE_SITE_RATES, commercialLargeSiteRate, commercialLargeSiteStart,
    COMMERCIAL_ADDONS, COMMERCIAL_INCLUDED, commercialAddonsFor, commercialAddonUnitPrice,
    COMMERCIAL_VALID_MONTHS, TERM_WEEKS, WEEKS_PER_MONTH, billedVisitsPerCycle, scheduledVisits, billedVisitsForBooking,
  };

})(typeof globalThis !== "undefined" ? globalThis : window);
