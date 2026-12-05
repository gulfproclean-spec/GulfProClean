// commercial-sections.jsx
// ---------------------------------------------------------------------------
// The commercial side's own sections. Loaded after gulfproclean-shared.jsx,
// which supplies Nav/Hero/Kicker/Services/PlanList/Quote and the data hooks
// these components rely on.
//
// PRICING: the calculator estimates crew-hours from the actual facility scope
// (restrooms, break rooms, offices/suites, entrances, floor area) and prices
// those hours through window.GPC_PRICING (pricing-model.js), which holds the
// cost floor and market-positioning logic. No bedrooms — this is the
// commercial counterpart to the residential room-count model.
// DEFAULT_PRICING_COMMERCIAL below is retained only as the admin-editable
// reference table; it no longer sets the quote.
//
// The per-visit rate also depends on visits per week and property type, and
// new customers get 50% off the first visit on a no-contract Biweekly or
// Monthly plan (GPC_PRICING.newCustomerFirstVisit). All of it lives in
// pricing-model.js; RateCard below renders them from there, so the
// published rate card can't drift from what the calculator charges.
//
// est.price from GPC_PRICING.quote() IS ALREADY the one-time standard price
// (cost floor vs. 92.5%-of-market, whichever is higher) — do not multiply it
// by anything further before displaying it as "standardPrice." Recurring
// plans discount off it directly, and that discount is clamped so it can
// never drop below est.recurringCostFloor — a plan discount is a margin decision, not
// a license to sell a visit at a loss. See the Calculator component for the
// clamp and monthlyDiscountFor for the current ladder.
// ---------------------------------------------------------------------------

// Every other mention of the new-customer 50% uses the banner's red with a star.
const OFFER_RED = "#b91c1c";

const DEFAULT_PRICING_COMMERCIAL = [
  { band_order: 1, band_label: "1× Weekly", max_sqft: null, essential: 175, preferred: 225, premium: 325, unavailable: false },
  { band_order: 2, band_label: "2× Weekly", max_sqft: null, essential: 161, preferred: 207, premium: 299, unavailable: false },
  { band_order: 3, band_label: "3× Weekly", max_sqft: null, essential: 154, preferred: 198, premium: 286, unavailable: false },
  { band_order: 4, band_label: "5× Weekly", max_sqft: null, essential: 144, preferred: 185, premium: 267, unavailable: false },
];

// A small representative office, used only for "starting at" figures on the
// plans page. Priced through the same engine as a real quote so the headline
// number can never drift from what the calculator actually says.
const COM_STARTER_PROPERTY = { sqft: 1500, restrooms: 2, breakRooms: 1, offices: 4, entrances: 1 };

// The new-customer offer, in one line, wherever a page mentions it.
// Limited time: bookings made through Dec 7 2026 (pricing-model.js NEW_CUSTOMER_OFFER).
const NEW_CUSTOMER_LINE = "New customers: 50% off your first visit on Biweekly & Monthly plans booked by Dec 7";

// The published commercial rate card: per-visit rates per sq ft by how often
// we clean, for the Essential tier at a standard office. Read straight from
// pricing-model.js. The new-customer offer is 50% off the first visit, not a lower rate.
// Starting rates for sites over 5,000 sq ft. They get a custom quote; these
// show where that quote starts.
function LargeSiteRates({ navy }) {
  if (!window.GPC_PRICING || !GPC_PRICING.COMMERCIAL_LARGE_SITE_RATES) return null;
  const P = GPC_PRICING;
  const fmt = (n) => "$" + n.toFixed(3).replace(/0$/, "");
  const th = { textAlign: "left", fontSize: 13, color: "#7a746a", fontWeight: 500, padding: "0 16px 10px 0", borderBottom: `2px solid ${navy}` };
  const td = { fontSize: 14, color: navy, padding: "10px 16px 10px 0", borderBottom: "1px solid #e3ded2" };
  const label = { "Standard office": "Office", "Retail / high traffic": "Retail", "Medical": "Medical office", "Restaurant": "Restaurant" };
  return (
    <div id="large-sites" style={{ border: "1px solid #e3ded2", borderRadius: 8, background: "#fff", padding: "22px 24px", marginTop: 24 }}>
      <p style={{ fontSize: 13, fontWeight: 600, color: navy, margin: 0, textTransform: "uppercase", letterSpacing: "0.06em" }}>Sites over 5,000 sq ft · starting rates</p>
      <p style={{ fontSize: 14, color: "#3d4a4d", margin: "8px 0 0", lineHeight: 1.6 }}>Larger sites get a custom quote. These are the starting rates per sq ft, per visit, on the Essential tier. Your final price comes with your quote.</p>
      <div style={{ overflowX: "auto", marginTop: 14 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 460 }}>
          <thead>
            <tr>
              <th style={th}>Business type</th>
              <th style={th}>Weekly or less</th>
              <th style={th}>2–3 visits a week</th>
              <th style={th}>4+ visits a week</th>
            </tr>
          </thead>
          <tbody>
            {P.COMMERCIAL_LARGE_SITE_TYPES.map(type => {
              const r = P.COMMERCIAL_LARGE_SITE_RATES[type];
              return (
                <tr key={type}>
                  <td style={td}>{label[type] || type}</td>
                  <td style={td}>{fmt(r.weekly)}</td>
                  <td style={td}>{fmt(r.twoToThree)}</td>
                  <td style={td}>{fmt(r.fourPlus)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 12.5, color: "#7a746a", margin: "12px 0 0", lineHeight: 1.6 }}>
        Over 10,000 sq ft, weekly cleaning starts at {fmt(P.COMMERCIAL_LARGE_SITE_RATES["Standard office"].weeklyOver10k)} for offices and {fmt(P.COMMERCIAL_LARGE_SITE_RATES["Retail / high traffic"].weeklyOver10k)} for retail.
        {" "}Preferred adds {Math.round((P.TIER_MULTIPLIER.Preferred - 1) * 100)}% and Premium {Math.round((P.TIER_MULTIPLIER.Premium - 1) * 100)}%.
        {" "}<a href="/contact.html" style={{ color: "#8a6221", fontWeight: 600 }}>Request a custom quote</a>
      </p>
    </div>
  );
}

function RateCard({ navy, gold }) {
  if (!window.GPC_PRICING) return null;
  const P = GPC_PRICING;
  const fmt = (n) => "$" + n.toFixed(3).replace(/0$/, "");
  const types = Object.entries(P.COM_FACTORS.propertyType).filter(([, v]) => v > 0)
    .map(([k, v]) => `${k} +${Math.round(v * 100)}%`).join(" · ");
  const th = { textAlign: "left", fontSize: 13, color: "#7a746a", fontWeight: 500, padding: "0 16px 10px 0", borderBottom: `2px solid ${navy}` };
  const td = { fontSize: 14, color: navy, padding: "10px 16px 10px 0", borderBottom: "1px solid #e3ded2" };
  return (
    <div id="rate-card" style={{ border: "1px solid #e3ded2", borderRadius: 8, background: "#fff", padding: "22px 24px", marginTop: 24 }}>
      <p style={{ fontSize: 13, fontWeight: 600, color: navy, margin: 0, textTransform: "uppercase", letterSpacing: "0.06em" }}>Rate card · per visit, per sq ft</p>
      {GPC_PRICING.newCustomerOfferActive() && (
        <p style={{ fontSize: 14, color: OFFER_RED, fontWeight: 700, margin: "8px 0 0" }}>
          ⭐ {NEW_CUSTOMER_LINE}.
        </p>
      )}
      <div style={{ overflowX: "auto", marginTop: 14 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 380 }}>
          <thead>
            <tr>
              <th style={th}>How often we clean</th>
              <th style={th}>Rate</th>
            </tr>
          </thead>
          <tbody>
            {P.COMMERCIAL_RATE_PER_SQFT.map(b => {
              const regular = b.ref * P.POSITION_FACTOR;
              return (
                <tr key={b.label}>
                  <td style={td}>{b.label}</td>
                  <td style={td}>{fmt(regular)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 12.5, color: "#7a746a", margin: "12px 0 0", lineHeight: 1.6 }}>
        Essential tier, standard office. Preferred adds {Math.round((P.TIER_MULTIPLIER.Preferred - 1) * 100)}% and Premium {Math.round((P.TIER_MULTIPLIER.Premium - 1) * 100)}%. By property type: {types}.
        {" "}Every quote is also checked against your facility's real scope, so small or restroom-heavy sites can price higher, and no visit is under ${P.COST_MODEL.commercialMinimumByFrequency.weekly} (${P.COST_MODEL.commercialMinimumByFrequency.twoToThree} at 2-3 visits a week, ${P.COST_MODEL.commercialMinimumByFrequency.fourPlus} at 4 or more).
        {" "}Recurring plans take 5% (every 2 weeks), 7% (monthly), 10% (6 months) or 15% (12 months) off these rates.
      </p>
    </div>
  );
}

// What each tier adds, in order. The tier page, the plan cards and the
// website chat all read these lists (the chat keeps a checked copy).
const COM_TIER_GROUPS = [
    ["Essential Clean", ["Trash & recycling", "Restroom restock & sanitize", "Floors (vacuum/mop)", "Surface wipe-down", "Entryway & glass doors", "Break room surfaces", "Dusting reachable surfaces"]],
    ["Preferred Clean", ["Interior glass & partitions", "Baseboards", "Detailed restroom fixtures", "High-touch disinfection", "Kitchen/break room appliance exteriors", "Window sills"]],
    ["Premium", ["Floor scrub & burnish", "Interior windows", "Vents & light fixtures", "Upholstery spot clean", "Detailed baseboards & corners", "Behind/under movable furniture", "Restroom grout & fixture detail"]]
];

function ServiceTiers({ navy, gold }) {
  const groups = COM_TIER_GROUPS;
  const tierNames = groups.map(g => g[0]);
  const rows = groups.flatMap(([tier, items]) => items.map(item => ({ item, from: tierNames.indexOf(tier) })));
  return (
    <section id="tiers" style={{ padding: "56px clamp(20px,5vw,56px)", maxWidth: 1200, margin: "0 auto" }}>
      <Kicker gold="#8a6221">Service tiers</Kicker>
      <h1 style={{ fontFamily: "inherit", fontWeight: 300, fontSize: 32, color: navy, margin: 0, maxWidth: 640 }}>Choose how deep we go</h1>
      <p style={{ fontSize: 14, color: "#7a746a", marginTop: 10 }}>Each tier includes everything in the tier before it, then adds more. Here is what you get and what each step up adds.</p>
      <PricingRanges navy={navy} gold={gold} side="commercial" />
      <RateCard navy={navy} gold={gold} />
      <LargeSiteRates navy={navy} />
      <p style={{ fontSize: 13, color: "#7a746a", margin: "-4px 0 0" }}>Ranges span a small office up to a large facility — recurring plans discount further off these numbers. <a href="commercial-quote.html" style={{ color: "#8a6221" }}>Get your exact price</a> in under a minute — no account needed.</p>
      <TierBuildUp navy={navy} gold={gold} groups={groups} />
      <p style={{ fontSize: 15, fontWeight: 600, color: navy, margin: "40px 0 0" }}>Compare all three at a glance</p>
      <div style={{ overflowX: "auto", marginTop: 16 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", fontSize: 13, color: "#7a746a", fontWeight: 500, padding: "0 16px 12px 0", borderBottom: `2px solid ${navy}` }}>Included</th>
              {tierNames.map(name => (
                <th key={name} style={{ textAlign: "center", fontSize: 15, color: navy, fontWeight: 600, padding: "0 16px 12px", borderBottom: `2px solid ${navy}` }}>{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, from }) => (
              <tr key={item}>
                <td style={{ fontSize: 14, color: navy, padding: "10px 16px 10px 0", borderBottom: "1px solid #e3ded2" }}>{item}</td>
                {tierNames.map((name, i) => (
                  <td key={name} style={{ textAlign: "center", padding: "10px 16px", borderBottom: "1px solid #e3ded2" }}>
                    {i >= from && <span style={{ color: gold, fontWeight: 700 }}>✓</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Plans({ navy, gold, booking, setBooking, onSelectPlan, pricing, showCards = true }) {
  // "Starting at" figures come from the same pricing engine the calculator
  // uses, on a defined starter facility — so this section can never quote a
  // number the calculator would not honor. est.price is already the fully
  // market-positioned one-time price; nothing further is applied to it here.
  const quoteFor = (name) => {
    if (!window.GPC_PRICING) return null;
    return GPC_PRICING.quote("commercial", COM_STARTER_PROPERTY, name);
  };
  // Monthly plan price on the starter property at the card's cadence:
  // the no-contract monthly per-visit price x visits in a monthly cycle,
  // the same sum the monthly invoice uses (visits per week x 52/12 weeks).
  const monthlyFor = (name, calcFrequency) => {
    if (!window.GPC_PRICING) return null;
    const vpw = parseInt(calcFrequency, 10) || 1;
    const q = GPC_PRICING.quote("commercial", { ...COM_STARTER_PROPERTY, visitsPerWeek: vpw }, name);
    const perVisit = GPC_PRICING.recurringPerVisit(q, "Monthly", 1);
    return { perVisit, monthly: perVisit * GPC_PRICING.billedVisitsPerCycle("commercial", 1, vpw) };
  };

  const subs = [
    ["Essential", null, "Small offices · Light traffic", "1 cleaning / week · weekly cadence",
      ["1 cleaning per week", "Ideal for small offices & retail", "Priced by facility scope", "Skip & reschedule anytime", "Cloud-synced schedule"],
      "1 visit weekly"],
    ["Preferred", null, "Restaurants · Multi-tenant · Daily traffic", "3 cleanings / week · standard cadence",
      ["3 cleanings per week", "Best value for most businesses", "Priced by facility scope", "Cloud-synced schedule"],
      "3 visits weekly"],
    ["Premium", "Recommended", "High-traffic sites · Portfolios", "5 cleanings / week · weekly cadence",
      ["5 cleanings per week", "High-traffic & multi-site portfolios", "Priced by facility scope", "Priority arrival windows", "Cloud-synced schedule"],
      "5 visits weekly"]
  ];
  return (
    <section id="plans" style={{ background: CREAM, padding: "56px clamp(20px,5vw,56px)" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <Kicker gold="#8a6221">Booking</Kicker>
        <h1 style={{ fontFamily: "inherit", fontWeight: 300, fontSize: 36, color: navy, margin: 0, maxWidth: 640 }}>Book once, or let us handle it on repeat</h1>
        <p style={{ fontSize: 14, color: "#7a746a", marginTop: 10 }}>Pricing scales with your facility's scope — <a href="commercial-quote.html" style={{ color: "#8a6221" }}>see your exact price</a> on the pricing page. Plan discounts are a limited-time offer.</p>

        {showCards && (
          <div onClick={() => setBooking("One-Time")} style={{ border: `1px solid ${booking === "One-Time" ? gold : "#d8d3c8"}`, boxShadow: booking === "One-Time" ? `0 0 0 3px ${gold}22` : "none", borderRadius: 6, padding: "28px 30px", background: "#fff", cursor: "pointer", marginTop: 44 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24, flexWrap: "wrap" }}>
              <div>
                <h3 style={{ fontFamily: "inherit", fontWeight: 500, fontSize: 22, color: navy, margin: 0 }}>One-time clean</h3>
                <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "#3d4a4d", marginTop: 8, maxWidth: "56ch" }}>A single visit — post-construction cleanup, event turnover or a one-off deep clean. No commitment, scheduled around your hours.</p>
              </div>
              <a href="commercial-quote.html" style={{ flex: "none", border: `1px solid ${navy}`, color: navy, fontWeight: 600, fontSize: 14, padding: "11px 20px", borderRadius: 3 }}>Get one-time pricing</a>
            </div>
            <div style={{ display: "flex", gap: 24, marginTop: 20, flexWrap: "wrap" }}>
              {subs.map(([name]) => {
                const q = quoteFor(name);
                const p = q && q.price;
                return (
                  <div key={name}>
                    <p style={{ fontSize: 12.5, color: "#7a746a", margin: 0 }}>{name}</p>
                    <p style={{ fontSize: 18, fontWeight: 600, color: "#8a6221", margin: "2px 0 0" }}>
                      {p ? <>Starting at ${Math.round(p)}<span style={{ fontSize: 12, fontWeight: 400, color: "#7a746a" }}> / visit</span></> : "See your price"}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {showCards && (
          <>
            <p id="recurring-plans" style={{ fontSize: 20, fontWeight: 500, color: navy, marginTop: 56, marginBottom: 0, scrollMarginTop: 90 }}>Recurring plans</p>
            <p style={{ fontSize: 14.5, color: "#7a746a", marginTop: 8, maxWidth: "56ch" }}>Standing coverage for offices, clinics, shops and restaurants, billed as one monthly price. The monthly plan has no contract: cancel anytime, with no minimum term and no fee to end it. A 6- or 12-month term (26 or 52 weeks) lowers the rate further. The more often we come, the lower the rate per visit.</p>
            {GPC_PRICING.newCustomerOfferActive() && <p style={{ fontSize: 14, color: OFFER_RED, fontWeight: 700, marginTop: 6, maxWidth: "56ch" }}>⭐ {NEW_CUSTOMER_LINE}, then the plan rate.</p>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 28, marginTop: 28 }} onClick={() => setBooking("Subscription")}>
              {subs.map(([name, badge, audience, cadence, features, calcFrequency]) => (
                <div key={name} style={{ border: `1px solid ${badge ? gold : (booking === "Subscription" ? gold : "#d8d3c8")}`, boxShadow: badge ? `0 0 0 3px ${gold}22` : "none", borderRadius: 6, padding: "30px 26px", background: "#fff", cursor: "pointer", position: "relative" }}>
                  {badge && <span style={{ position: "absolute", top: -12, left: 26, background: gold, color: navy, fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", padding: "4px 10px", borderRadius: 20 }}>{badge}</span>}
                  <h4 style={{ fontFamily: "inherit", fontWeight: 500, fontSize: 20, color: navy, margin: 0 }}>{name}</h4>
                  <p style={{ fontSize: 12.5, color: "#7a746a", margin: "6px 0 0" }}>{audience}</p>
                  <p style={{ fontSize: 12.5, color: "#7a746a", margin: "16px 0 0" }}>{cadence}</p>
                  {(() => { const m = monthlyFor(name, calcFrequency); return m ? (
                    <p style={{ fontSize: 18, fontWeight: 600, color: "#8a6221", margin: "10px 0 0" }}>From ${Math.round(m.monthly).toLocaleString("en-US")}<span style={{ fontSize: 12, fontWeight: 400, color: "#7a746a" }}> / month · about ${Math.round(m.perVisit)} a visit</span></p>
                  ) : null; })()}
                  <TierScopeLine gold={gold} groups={COM_TIER_GROUPS} tier={name} href="commercial-tiers.html#tiers" />
                  <PlanList gold={gold} items={features} />
                  <a href={quoteLinkFor("commercial", { tier: name, frequency: calcFrequency })} style={{ display: "inline-block", marginTop: 22, background: gold, color: navy, fontWeight: 600, fontSize: 14, padding: "11px 20px", borderRadius: 3, width: "100%", textAlign: "center", boxSizing: "border-box" }}>Choose {name} — get your price</a>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

// Published add-on rates by business type, read from the same catalog the
// calculator and the server price from (pricing-model.js COMMERCIAL_ADDONS).
const ADDON_UNIT_WORDS = {
  sqft: "per sq ft", hardFloorSqft: "per sq ft of hard floor", carpetSqft: "per sq ft of carpet",
  restrooms: "per restroom", areas: "per kitchen or service area", entrances: "per entrance", offices: "per room",
};
function addonRateText(spec) {
  const parts = Object.entries(spec.parts).map(([unit, rate]) =>
    ("$" + (rate < 1 ? rate.toFixed(2) : rate) + " " + (ADDON_UNIT_WORDS[unit] || "")).trim());
  return parts.join(" + ") + ", $" + spec.min + " minimum";
}
function AddonRateList({ navy }) {
  if (!window.GPC_PRICING) return null;
  const types = Object.keys(GPC_PRICING.COMMERCIAL_INCLUDED);
  const title = (t) => t === "Retail / high traffic" ? "Retail" : t === "Standard office" ? "Office" : t;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20, marginTop: 28 }}>
      {types.map(t => (
        <div key={t} style={{ background: "#fff", border: "1px solid #d8d3c8", borderRadius: 6, padding: "20px 22px" }}>
          <h3 style={{ fontFamily: "inherit", fontWeight: 500, fontSize: 18, color: navy, margin: 0 }}>{title(t)}</h3>
          <p style={{ fontSize: 12.5, color: "#7a746a", margin: "6px 0 10px", lineHeight: 1.5 }}>Every visit includes: {GPC_PRICING.COMMERCIAL_INCLUDED[t].join(", ").toLowerCase()}.</p>
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {GPC_PRICING.commercialAddonsFor(t).map(name => (
              <li key={name} style={{ fontSize: 13, color: "#3d4a4d", padding: "6px 0", borderTop: "1px solid #f0ede5" }}>
                <strong style={{ color: navy, fontWeight: 600 }}>{name}</strong>
                <span style={{ display: "block", fontSize: 12, color: "#7a746a" }}>{addonRateText(GPC_PRICING.COMMERCIAL_ADDONS[name])}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function AddOns({ navy, gold }) {
  return (
    <section id="addons" style={{ background: CREAM, padding: "56px clamp(20px,5vw,56px)" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <Kicker gold="#8a6221">Add-ons</Kicker>
        <h1 style={{ fontFamily: "inherit", fontWeight: 300, fontSize: 32, color: navy, margin: 0, maxWidth: 640 }}>Commercial Add-On Services</h1>
        <p style={{ fontSize: 15.5, lineHeight: 1.6, color: "#3d4a4d", marginTop: 14, maxWidth: "58ch" }}>Each business type gets the add-ons that fit it. Your exact price is worked out from your square footage, floors, restrooms and service areas when you build your estimate.</p>
        <AddonRateList navy={navy} />
        <img src="assets/commercial-addons.jpg" alt="Commercial add-on services: post-construction cleanup, exterior window washing, high/low dusting, restroom deep sanitize, trash and dumpster area detail, carpet extraction, kitchen equipment degreasing, pressure washing entryways and dumpster pads" style={{ width: "100%", display: "block", marginTop: 32, borderRadius: 6 }} />
        <a href="commercial-quote.html" style={{ display: "inline-block", marginTop: 24, background: gold, color: navy, fontWeight: 600, fontSize: 14, padding: "11px 20px", borderRadius: 3 }}>Build your estimate</a>
      </div>
    </section>
  );
}

function Calculator({ navy, gold, pricing, preset }) {
  const TIERS = ["Essential", "Preferred", "Premium"];
  const freqAdj = { "1 visit weekly": 0, "2 visits weekly": 0, "3 visits weekly": 0, "4 visits weekly": 0, "5 visits weekly": 0, "6 visits weekly": 0, "7 visits weekly": 0 };
  // Recalibrated against two real competitors (Catalina Cleaning and Two
  // Maids): both discount recurring maintenance visits far more steeply off
  // their one-time/deep-clean rate than the previous 5-15% ladder did.
  // Ordering stays monotonic with commitment length — the same
  // "No-Commitment vs. committed term" structure disclosed in the Service
  // Agreement on book.html. If these numbers change again, book.html's
  // AGREEMENT_SECTIONS (BILLING PLANS / SUBSCRIPTION DISCOUNT sections) must
  // be updated in the same pass — that text is what the customer actually
  // signs, and its refund-reconciliation math is keyed to these percentages.
  // The ladder lives in pricing-model.js so the calculator and the server
  // cannot state different numbers. Do not redefine it here.
  const monthlyDiscountFor = (m) => GPC_PRICING.monthlyDiscountFor(m);
  // The monthly and every-2-weeks plans are no-contract: cancel anytime, no
  // minimum term and no fee to end the plan. The 6- and 12-month terms run
  // 26 or 52 weeks from the requested start date and bill monthly.
  const BILLING_PLANS = [
    { key: "monthly", label: "Monthly plan, no contract (7% off)", booking: "Monthly", months: 1 },
    { key: "biweekly", label: "Billed every 2 weeks, no contract (5% off)", booking: "Monthly", months: 0.5 },
    { key: "6-month", label: "6-month term, 26 weeks (10% off)", booking: "Monthly", months: 6 },
    { key: "12-month", label: "12-month term, 52 weeks (15% off)", booking: "Monthly", months: 12 },
    { key: "one-time", label: "One-time or deep clean (per visit)", booking: "One-time", months: 1 },
  ];
  // Add-ons and their prices come from pricing-model.js (COMMERCIAL_ADDONS),
  // the same catalog the server charges from. Only the add-ons offered for
  // the chosen business type are shown.

  const occupancyDesc = {
    "Light": "Primarily employees, limited visitors",
    "Moderate": "Regular employee and visitor traffic",
    "Heavy": "Frequent customers, visitors, or public traffic",
    "Very heavy": "Continuous or high-volume public traffic"
  };
  const hardFloorDesc = {
    "0–25%": "Mostly carpet — less than 25% hard floor",
    "26–50%": "Mixed — about 25–50% hard floor",
    "51–75%": "Mostly hard floor — about 50–75% hard floor",
    "76–100%": "Almost entirely hard floor — 75%+ hard floor"
  };

  const [sqft, setSqft] = React.useState("");
  const [restrooms, setRestrooms] = React.useState("");
  const [breakRooms, setBreakRooms] = React.useState("");
  const [offices, setOffices] = React.useState("");
  const [entrances, setEntrances] = React.useState("1");
  const [areas, setAreas] = React.useState("");
  const [tier, setTier] = React.useState("");
  const [propertyType, setPropertyType] = React.useState("");
  const [occupancy, setOccupancy] = React.useState("");
  const [hardFloorPct, setHardFloorPct] = React.useState("");
  const [afterHours, setAfterHours] = React.useState("");
  const [frequency, setFrequency] = React.useState("");
  const [addons, setAddons] = React.useState([]);
  const [addonQty, setAddonQty] = React.useState({});
  // A monthly, no-contract plan is the default for recurring work.
  const [booking, setBooking] = React.useState("Monthly");
  const [months, setMonths] = React.useState(1);
  const [presetNotice, setPresetNotice] = React.useState(false);
  React.useEffect(() => {
    if (!preset) return;
    setTier(preset.tier);
    setFrequency(preset.frequency);
    setBooking("Monthly");
    setPresetNotice(true);
  }, [preset]);
  const [firstName, setFirstName] = React.useState(() => quoteLeadField("firstName"));
  const [lastName, setLastName] = React.useState(() => quoteLeadField("lastName"));
  const [phone, setPhone] = React.useState(() => quoteLeadField("phone"));
  const [addressLine1, setAddressLine1] = React.useState("");
  const [unit, setUnit] = React.useState("");
  const [city, setCity] = React.useState("");
  const stateVal = "FL"; // service area is Florida-only
  const [zip, setZip] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const toggleAddon = (name) => setAddons(a => a.includes(name) ? a.filter(x => x !== name) : [...a, name]);
  const setAddonQtyFor = (name, val) => setAddonQty(q => ({ ...q, [name]: Number(val) }));

  const sqftNum = Number(sqft) || 0;
  const areasNum = Number(areas) || 0;
  const restroomsNum = Number(restrooms) || 0;

  const facilityInput = {
    sqft: sqftNum,
    restrooms: restroomsNum,
    breakRooms: Number(breakRooms) || 0,
    offices: Number(offices) || 0,
    entrances: Number(entrances) || 0,
    propertyType, occupancy, hardFloorPct, afterHours,
    // Per-visit rate depends on how often we come (pricing-model.js
    // COMMERCIAL_RATE_PER_SQFT). A one-time visit is priced as weekly.
    visitsPerWeek: booking === "One-time" ? 1 : (parseInt(frequency, 10) || 1),
  };

  // Over 5,000 sq ft gets special pricing: no automatic price, a custom quote.
  const specialPricing = GPC_PRICING.commercialNeedsSpecialPricing(sqftNum);
  const hasScope = !specialPricing && !!tier && sqftNum > 0 && restrooms !== "" && breakRooms !== "" &&
    offices !== "" && areas !== "" && !!propertyType && !!occupancy && !!hardFloorPct;
  const hasAllInputs = hasScope && !!booking && (booking === "One-time" || !!frequency);

  const est = (hasScope && window.GPC_PRICING)
    ? GPC_PRICING.quote("commercial", facilityInput, tier)
    : null;

  const addonInput = { ...facilityInput, areas: areasNum };
  const availableAddons = propertyType ? GPC_PRICING.commercialAddonsFor(propertyType) : [];
  const addonPrice = (name) => GPC_PRICING.commercialAddonUnitPrice(name, addonInput) || 0;
  // Changing the business type drops add-ons that type doesn't offer.
  React.useEffect(() => {
    setAddons(a => a.filter(n => availableAddons.includes(n)));
  }, [propertyType]);
  // est.price IS the standard one-time price — already positioned against
  // the cost floor and the market reference by pricing-model.js. Nothing
  // further is applied here; recurring plans discount directly off it.
  const standardPrice = est ? est.price : 0;
  const nominalDiscountPct = booking === "Monthly" ? monthlyDiscountFor(months) : 0;
  const nominalAfterBooking = booking === "One-time" ? standardPrice : standardPrice * (1 - nominalDiscountPct);
  // The clamp lives in pricing-model.js (recurringPerVisit) so the calculator,
  // the server and the Service Agreement cannot disagree about what a plan
  // costs. It clamps at the RECURRING cost floor — a maintenance visit's real
  // cost — not the one-time floor. Clamping at the one-time floor here was
  // what made every advertised subscription discount deliver ~0%.
  const afterBooking = est ? GPC_PRICING.recurringPerVisit(est, booking, months) : nominalAfterBooking;
  const perVisit = afterBooking;
  const discount = Math.max(0, standardPrice - perVisit);
  // What the customer actually receives, in percent — derived from the real
  // dollar discount rather than restated from monthlyDiscountFor, so the
  // displayed number stays honest even when the floor clamp above kicks in.
  const appliedDiscountPct = standardPrice > 0 ? discount / standardPrice : 0;
  const displayFrequency = booking === "One-time" ? "1 visit" : frequency;
  const billingKey = !booking ? "" : booking === "One-time" ? "one-time" : (months >= 12 ? "12-month" : months >= 6 ? "6-month" : months >= 1 ? "monthly" : "biweekly");
  const bookingLabel = !booking ? "" : booking === "One-time" ? "One-time" : (months >= 12 ? "12-month term (52 weeks)" : months >= 6 ? "6-month term (26 weeks)" : months >= 1 ? "Monthly plan, no contract" : "Every 2 weeks, no contract");
  const isTerm = booking === "Monthly" && months >= 6;
  const setBillingPlan = (key) => {
    if (!key) { setBooking(""); setMonths(1); return; }
    const plan = BILLING_PLANS.find(p => p.key === key);
    if (!plan) return;
    setBooking(plan.booking);
    setMonths(plan.months);
  };
  const visitsPerWeek = parseInt(frequency, 10) || 1;
  // Plans are priced on 52 weeks a year, the same as functions/_lib/pricing.js:
  // a monthly bill pays for about 4.33 weeks of visits, and a 6- or 12-month
  // term schedules and prices 26 or 52 weeks of visits.
  const visitsCount = !booking ? 0 : booking === "One-time" ? 1 : GPC_PRICING.scheduledVisits(months, visitsPerWeek);
  // Visits the booking's price pays for (one bill, or the whole term).
  const billedVisits = !booking ? 0 : booking === "One-time" ? 1 : GPC_PRICING.billedVisitsForBooking("commercial", months, visitsPerWeek);
  // Visits one bill pays for.
  const cycleVisits = !booking ? 0 : booking === "One-time" ? 1 : GPC_PRICING.billedVisitsPerCycle("commercial", months, visitsPerWeek);
  const addonOccurrences = (name) => { const v = addonQty[name]; return v && v <= visitsCount ? v : visitsCount; };
  // An add-on booked for every visit is billed with the visits.
  const isEveryVisit = (name) => visitsCount > 1 && addonOccurrences(name) >= visitsCount;
  const addonTotal = (name) => addonPrice(name) * (isEveryVisit(name) ? billedVisits : addonOccurrences(name));
  const totalAddons = addons.reduce((sum, name) => sum + addonTotal(name), 0);
  const grossTotal = standardPrice * billedVisits;
  // New customers: 50% off the first visit on a no-contract Biweekly or
  // Monthly plan (pricing-model.js newCustomerFirstVisit). Whether they are
  // new is confirmed on the booking page, so the price shown here is the
  // regular plan price and the offer is shown as its own line.
  const newCustomerOffer = est && booking ? GPC_PRICING.newCustomerFirstVisit(est, booking, months, { firstTime: true }) : null;
  const finalDiscounted = (perVisit * billedVisits) + totalAddons;
  const totalBeforeDiscount = grossTotal + totalAddons;
  const totalDiscountAmount = discount * billedVisits;
  const FL_TAX_RATE = 0.06;
  const tax = finalDiscounted * FL_TAX_RATE;
  const totalWithTax = finalDiscounted + tax;
  // What every bill on a plan charges: the visits plus add-ons booked for
  // every visit. Other add-ons bill once, on the first bill only, which is
  // how functions/_lib/subscription-billing.js bills Stripe.
  const everyVisitAddons = addons.reduce((sum, name) => sum + (isEveryVisit(name) ? addonPrice(name) * cycleVisits : 0), 0);
  const oneTimeAddons = addons.reduce((sum, name) => sum + (isEveryVisit(name) ? 0 : addonTotal(name)), 0);
  const recurringWithTax = booking === "One-time" ? totalWithTax : (perVisit * cycleVisits + everyVisitAddons) * (1 + FL_TAX_RATE);
  const firstBillWithTax = booking === "One-time" ? totalWithTax
    : recurringWithTax + oneTimeAddons * (1 + FL_TAX_RATE);

  // Sites over 5,000 sq ft: carry what they entered into the contact form
  // (custom-quote.js reads it back there), so the request arrives filled in.
  // sessionStorage keeps their name and phone out of the address bar.
  const goCustomQuote = (e) => {
    if (e) e.preventDefault();
    const vpw = booking === "One-time" ? 1 : (parseInt(frequency, 10) || 1);
    const st = GPC_PRICING.commercialLargeSiteStart({ type: propertyType, sqft: sqftNum, visitsPerWeek: vpw, tier: tier || "Essential" });
    const address = [addressLine1.trim(), unit.trim(), [city.trim(), zip.trim() ? `${stateVal} ${zip.trim()}` : ""].filter(Boolean).join(", ")].filter(Boolean).join(", ");
    try {
      sessionStorage.setItem("gpc_custom_quote", JSON.stringify({
        savedAt: Date.now(), sqft: sqftNum, propertyType: propertyType || "Standard office", visitsPerWeek: vpw,
        tier: tier || "Essential", plan: bookingLabel,
        restrooms: restrooms === "" ? null : restroomsNum, breakRooms: breakRooms === "" ? null : Number(breakRooms),
        offices: offices === "" ? null : Number(offices), entrances: entrances === "" ? null : Number(entrances),
        areas: areas === "" ? null : Number(areas), occupancy, hardFloorPct, afterHours,
        firstName: firstName.trim(), lastName: lastName.trim(), phone: phone.trim(), address, notes: notes.trim(),
        startPerVisit: st.perVisit, startMonthly: booking === "One-time" ? null : st.monthly,
      }));
    } catch (err) { /* storage off: the form opens empty */ }
    window.location.href = "/contact.html?quote=custom";
  };
  // Every field is required except Unit and Notes. Marked in red once they
  // press Book It.
  const [showReq, setShowReq] = React.useState(false);
  const missingMap = {
    firstName: !firstName.trim(), lastName: !lastName.trim(), phone: !phone.trim(),
    addressLine1: !addressLine1.trim(), city: !city.trim(), zip: !zip.trim(),
    sqft: !(sqftNum > 0), restrooms: restrooms === "", breakRooms: breakRooms === "", offices: offices === "",
    entrances: entrances === "", areas: areas === "", propertyType: !propertyType, occupancy: !occupancy,
    hardFloorPct: !hardFloorPct, afterHours: !afterHours,
    billing: !booking, tier: !tier, frequency: booking !== "One-time" && !frequency,
  };
  const anyMissing = Object.values(missingMap).some(Boolean);
  const miss = (k) => showReq && !!missingMap[k];
  const handleBookIt = () => {
    if (specialPricing) { goCustomQuote(); return; }
    if (anyMissing || !hasAllInputs) { setShowReq(true); scrollToFirstMissing(); return; }
    const fullAddress = [addressLine1.trim(), unit.trim(), `${city.trim()}, ${stateVal} ${zip.trim()}`].filter(Boolean).join(", ");
    sessionStorage.setItem("gpc_booking_draft", JSON.stringify({
      page: "commercial",
      firstName: firstName.trim(), lastName: lastName.trim(), phone: phone.trim(),
      addressLine1: addressLine1.trim(), unit: unit.trim(), city: city.trim(), state: stateVal, zip: zip.trim(),
      address: fullAddress,
      notes: notes.trim(),
      sqft, restrooms, breakRooms, offices, entrances, areas,
      propertyType, occupancy, hardFloorPct, afterHours,
      estimatedHours: est ? est.hours : null,
      tier, booking, months, frequency, displayFrequency, bookingLabel,
      addons: addons.map(name => ({ name, occurrences: addonOccurrences(name), unitPrice: addonPrice(name), total: addonTotal(name), everyVisit: isEveryVisit(name) })),
      addonsTotalAmount: totalAddons,
      allAddonPricing: Object.fromEntries(availableAddons.map(name => [name, addonPrice(name)])),
      standardPrice, afterBooking, visitsCount, billedVisits, grossTotal,
      regularPrice: est ? est.regularPrice : standardPrice,
      taxRate: FL_TAX_RATE,
    }));
    window.location.href = "book.html";
  };

  const money = (n) => {
    const cents = Math.round(n * 100);
    const dollars = cents / 100;
    return cents % 100 === 0
      ? dollars.toLocaleString("en-US")
      : dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  const selStyle = { minHeight: 36, padding: "6px 10px", fontSize: 14, border: "1px solid #d8d3c8", borderRadius: 3, fontFamily: "inherit", background: "#fff", width: "100%" };
  const labelStyle = { display: "block", fontSize: 12.5, color: "#7a746a", marginBottom: 6 };

  return (
    <section id="calculator" style={{ background: navy, padding: "48px clamp(20px,5vw,56px)" }}>
      <div style={{ maxWidth: 1000, margin: "0 auto" }}>
        <Kicker gold="#d9a94a">Pricing</Kicker>
        <h1 style={{ fontFamily: "inherit", fontWeight: 300, fontSize: 28, color: "#fff", margin: 0, maxWidth: 640 }}>Estimate your commercial price</h1>
        <p style={{ fontSize: 13.5, color: "rgba(255,255,255,0.7)", marginTop: 8, maxWidth: "60ch" }}>Priced per square foot by how often we clean and the type of property, then checked against your facility's actual scope — restrooms, break rooms, offices and floor area. An estimate; final pricing is confirmed on walkthrough.</p>
        {presetNotice && (
          <div style={{ background: "rgba(255,255,255,0.1)", border: `1px solid ${gold}`, borderRadius: 4, padding: "10px 14px", marginTop: 14, maxWidth: "60ch", fontSize: 13, color: "#fff" }}>
            We've pre-filled the {preset.tier} plan below. Fill in your facility scope for your exact price.
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, marginTop: 20, background: "#fff", borderRadius: 8, padding: 20 }}>
          <label><span style={labelStyle}>First name</span>
            <input type="text" placeholder="Jane" value={firstName} onChange={e => setFirstName(e.target.value)} style={reqStyle(selStyle, miss("firstName"))} data-req-missing={miss("firstName") ? "true" : undefined} />
              <ReqMsg show={miss("firstName")} />
          </label>
          <label><span style={labelStyle}>Last name</span>
            <input type="text" placeholder="Doe" value={lastName} onChange={e => setLastName(e.target.value)} style={reqStyle(selStyle, miss("lastName"))} data-req-missing={miss("lastName") ? "true" : undefined} />
              <ReqMsg show={miss("lastName")} />
          </label>
          <label><span style={labelStyle}>Phone</span>
            <input type="tel" placeholder="(850) 555-0123" value={phone} onChange={e => setPhone(e.target.value)} style={reqStyle(selStyle, miss("phone"))} data-req-missing={miss("phone") ? "true" : undefined} />
              <ReqMsg show={miss("phone")} />
          </label>
          <label style={{ gridColumn: "1 / -1" }}><span style={labelStyle}>Address</span>
            <input type="text" placeholder="123 Main St" value={addressLine1} onChange={e => setAddressLine1(e.target.value)} style={reqStyle(selStyle, miss("addressLine1"))} data-req-missing={miss("addressLine1") ? "true" : undefined} />
              <ReqMsg show={miss("addressLine1")} />
          </label>
          <label><span style={labelStyle}>Unit / suite # (optional)</span>
            <input type="text" placeholder="Suite 200" value={unit} onChange={e => setUnit(e.target.value)} style={selStyle} />
          </label>
          <label><span style={labelStyle}>City</span>
            <input type="text" placeholder="Destin" value={city} onChange={e => setCity(e.target.value)} style={reqStyle(selStyle, miss("city"))} data-req-missing={miss("city") ? "true" : undefined} />
              <ReqMsg show={miss("city")} />
          </label>
          <label><span style={labelStyle}>Zip code</span>
            <input type="text" inputMode="numeric" placeholder="32541" value={zip} onChange={e => setZip(e.target.value)} style={reqStyle(selStyle, miss("zip"))} data-req-missing={miss("zip") ? "true" : undefined} />
              <ReqMsg show={miss("zip")} />
          </label>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, gridColumn: "1 / -1" }}>
            <span style={labelStyle}>Notes for your cleaning crew (optional)</span>
            <textarea placeholder="Access instructions, alarm codes, areas to avoid, special requests…" value={notes} onChange={e => setNotes(e.target.value)} style={{ ...selStyle, minHeight: 70, resize: "vertical", fontFamily: "inherit" }} />
          </div>
        </div>

        <div style={{ marginTop: 20, background: "#fff", borderRadius: 8, padding: 28 }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: navy, margin: "0 0 4px", textTransform: "uppercase", letterSpacing: "0.06em" }}>Your facility</p>
          <QuoteSideSwitch current="commercial" />
          <p style={{ fontSize: 12.5, color: "#7a746a", margin: "0 0 18px" }}>Restrooms and break rooms take the longest per room; open floor area drives the rest.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 16 }}>
            <label><span style={labelStyle}>Property size (sq ft)</span>
              <input type="number" min="0" placeholder="e.g. 4000" value={sqft} onChange={e => setSqft(e.target.value)} style={reqStyle(selStyle, miss("sqft"))} data-req-missing={miss("sqft") ? "true" : undefined} />
              <ReqMsg show={miss("sqft")} />
            </label>
            <label><span style={labelStyle}>Restrooms</span>
              <input type="number" min="0" placeholder="e.g. 4" value={restrooms} onChange={e => setRestrooms(e.target.value)} style={reqStyle(selStyle, miss("restrooms"))} data-req-missing={miss("restrooms") ? "true" : undefined} />
              <ReqMsg show={miss("restrooms")} />
            </label>
            <label><span style={labelStyle}>Break rooms / kitchens</span>
              <input type="number" min="0" placeholder="e.g. 1" value={breakRooms} onChange={e => setBreakRooms(e.target.value)} style={reqStyle(selStyle, miss("breakRooms"))} data-req-missing={miss("breakRooms") ? "true" : undefined} />
              <ReqMsg show={miss("breakRooms")} />
            </label>
            <label><span style={labelStyle}>Offices / suites / treatment rooms</span>
              <input type="number" min="0" placeholder="e.g. 8" value={offices} onChange={e => setOffices(e.target.value)} style={reqStyle(selStyle, miss("offices"))} data-req-missing={miss("offices") ? "true" : undefined} />
              <ReqMsg show={miss("offices")} />
            </label>
            <label><span style={labelStyle}>Entrances / lobbies</span>
              <input type="number" min="0" value={entrances} onChange={e => setEntrances(e.target.value)} style={reqStyle(selStyle, miss("entrances"))} data-req-missing={miss("entrances") ? "true" : undefined} />
              <ReqMsg show={miss("entrances")} />
            </label>
            <label><span style={labelStyle}>Service areas (trash/kitchen)</span>
              <input type="number" min="0" placeholder="e.g. 2" value={areas} onChange={e => setAreas(e.target.value)} style={reqStyle(selStyle, miss("areas"))} data-req-missing={miss("areas") ? "true" : undefined} />
              <ReqMsg show={miss("areas")} />
            </label>
            <label><span style={labelStyle}>Business type</span>
              <select style={reqStyle(selStyle, miss("propertyType"))} data-req-missing={miss("propertyType") ? "true" : undefined} value={propertyType} onChange={e => setPropertyType(e.target.value)}>
                <option value="">Select</option>
                {Object.keys(GPC_PRICING.COM_FACTORS.propertyType).map(k => <option key={k} value={k}>{k}</option>)}
              </select>
              <ReqMsg show={miss("propertyType")} />
            </label>
            <label><span style={labelStyle}>How busy is the facility?</span>
              <select style={reqStyle(selStyle, miss("occupancy"))} data-req-missing={miss("occupancy") ? "true" : undefined} value={occupancy} onChange={e => setOccupancy(e.target.value)}>
                <option value="">Select</option>
                {Object.keys(GPC_PRICING.COM_FACTORS.occupancy).map(k => <option key={k} value={k}>{k}</option>)}
              </select>
              <ReqMsg show={miss("occupancy")} />
              {occupancy && <p style={{ fontSize: 12, color: "#7a746a", margin: "6px 0 0" }}>{occupancyDesc[occupancy]}</p>}
            </label>
            <label><span style={labelStyle}>Percent hard flooring</span>
              <select style={reqStyle(selStyle, miss("hardFloorPct"))} data-req-missing={miss("hardFloorPct") ? "true" : undefined} value={hardFloorPct} onChange={e => setHardFloorPct(e.target.value)}>
                <option value="">Select</option>
                {Object.keys(GPC_PRICING.COM_FACTORS.hardFloorPct).map(k => <option key={k} value={k}>{k}</option>)}
              </select>
              <ReqMsg show={miss("hardFloorPct")} />
              {hardFloorPct && <p style={{ fontSize: 12, color: "#7a746a", margin: "6px 0 0" }}>{hardFloorDesc[hardFloorPct]}</p>}
            </label>
            <label><span style={labelStyle}>When do we clean?</span>
              <select style={reqStyle(selStyle, miss("afterHours"))} data-req-missing={miss("afterHours") ? "true" : undefined} value={afterHours} onChange={e => setAfterHours(e.target.value)}>
                <option value="">Select</option>
                {Object.keys(GPC_PRICING.COM_FACTORS.afterHours).map(k => <option key={k} value={k}>{k}</option>)}
              </select>
              <ReqMsg show={miss("afterHours")} />
            </label>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 20, marginTop: 20, background: "#fff", borderRadius: 8, padding: 28 }}>
          <label><span style={labelStyle}>Select billing plan</span>
            <select style={reqStyle(selStyle, miss("billing"))} data-req-missing={miss("billing") ? "true" : undefined} value={billingKey} onChange={e => setBillingPlan(e.target.value)}>
              <option value="" disabled hidden></option>
              {BILLING_PLANS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
              <ReqMsg show={miss("billing")} />
          </label>
          <label><span style={labelStyle}>Service tier</span>
            <select style={reqStyle(selStyle, miss("tier"))} data-req-missing={miss("tier") ? "true" : undefined} value={tier} onChange={e => setTier(e.target.value)}>
              <option value="" disabled hidden></option>
              {TIERS.map(k => <option key={k} value={k}>{k}{k === "Premium" ? " ⭐ Recommended" : ""}</option>)}
            </select>
              <ReqMsg show={miss("tier")} />
          </label>
          <label><span style={labelStyle}>Cleaning frequency</span>
            {booking === "One-time" ? (
              <div style={{ ...selStyle, display: "flex", alignItems: "center", color: "#7a746a" }}>1 visit</div>
            ) : (<>
              <select style={reqStyle(selStyle, miss("frequency"))} data-req-missing={miss("frequency") ? "true" : undefined} value={frequency} onChange={e => setFrequency(e.target.value)}>
                <option value="" disabled hidden></option>
                {Object.keys(freqAdj).map(k => <option key={k} value={k}>{k}</option>)}
              </select>
              <ReqMsg show={miss("frequency")} />
            </>)}
          </label>
        </div>

        <div className="calc-two-col" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(280px,0.9fr)", gap: 20, marginTop: 20, alignItems: "start" }}>
          <label style={{ background: "#fff", borderRadius: 8, padding: 20 }}><span style={labelStyle}>{propertyType ? `Add-ons for ${propertyType === "Retail / high traffic" ? "retail" : propertyType.toLowerCase()}` : "Add-ons"}</span>
            {propertyType && GPC_PRICING.COMMERCIAL_INCLUDED[propertyType] && (
              <div style={{ fontSize: 12.5, color: "#3d4a4d", margin: "0 0 10px", lineHeight: 1.5 }}>
                <strong style={{ color: navy }}>Every visit includes:</strong> {GPC_PRICING.COMMERCIAL_INCLUDED[propertyType].join(" · ")}
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 320, overflowY: "auto", border: "1px solid #d8d3c8", borderRadius: 3, padding: 10 }}>
              {!propertyType && <p style={{ fontSize: 13, color: "#7a746a", margin: 0 }}>Pick your business type above to see the add-ons for your business.</p>}
              {availableAddons.map(name => (
                <div key={name} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", borderBottom: "1px solid #f0ede5", flexWrap: "wrap" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: navy }}>
                    <input type="checkbox" checked={addons.includes(name)} onChange={() => toggleAddon(name)} />
                    <span>{name}<span style={{ display: "block", fontSize: 11.5, color: "#7a746a" }}>{GPC_PRICING.COMMERCIAL_ADDONS[name].note}</span></span>
                  </label>
                  <span style={{ marginLeft: "auto", color: "#7a746a", fontSize: 13 }}>${money(addonPrice(name))}</span>
                  {addons.includes(name) && (
                    <select value={addonOccurrences(name)} onChange={e => setAddonQtyFor(name, e.target.value)} style={{ fontSize: 12, padding: "4px 8px", border: "1px solid #d8d3c8", borderRadius: 3, fontFamily: "inherit", background: "#faf8f3", flex: "0 0 auto", width: 140 }}>
                      {Array.from({ length: visitsCount }, (_, i) => i + 1).map(n => (
                        <option key={n} value={n}>{n === visitsCount ? (visitsCount === 1 ? "1 visit" : `Every visit (${n}×)`) : n === 1 ? "One-time (1×)" : `${n} of ${visitsCount} visits`}</option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
            </div>
          </label>
          <div style={{ background: "rgba(255,255,255,0.06)", borderRadius: 8, padding: "24px 28px", color: "#fff", position: "sticky", top: 20 }}>
            <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", margin: 0, textTransform: "uppercase", letterSpacing: "0.06em" }}>Summary</p>

            {specialPricing ? (
              <div style={{ marginTop: 14 }}>
                <p style={{ fontSize: 17, fontWeight: 600, color: "#fff", margin: "0 0 8px" }}>Special pricing for sites over 5,000 sq ft</p>
                {(() => {
                  const vpw = booking === "One-time" ? 1 : (parseInt(frequency, 10) || 1);
                  const st = GPC_PRICING.commercialLargeSiteStart({ type: propertyType, sqft: sqftNum, visitsPerWeek: vpw, tier: tier || "Essential" });
                  const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
                  return (
                    <p style={{ fontSize: 15, lineHeight: 1.6, color: "#fff", margin: "0 0 10px" }}>
                      Starting at about <strong>{money(st.perVisit)} a visit</strong>
                      {booking !== "One-time" && vpw > 0 ? <> (about {money(st.monthly)} a month)</> : null}
                      <span style={{ display: "block", fontSize: 13, color: "rgba(255,255,255,0.7)" }}>{(propertyType || "Standard office")}, {tier || "Essential"}, {vpw} visit{vpw === 1 ? "" : "s"} a week, at ${st.rate.toFixed(3).replace(/0$/, "")} a sq ft.</span>
                    </p>
                  );
                })()}
                <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "rgba(255,255,255,0.85)", margin: "0 0 14px" }}>Larger facilities get a custom quote built around your site, schedule and scope. Your final price comes with your quote. Send us your details and our team will get back to you.</p>
                <a href="/contact.html?quote=custom" onClick={goCustomQuote} style={{ display: "inline-block", background: "#b68235", color: "#fff", padding: "12px 20px", borderRadius: 6, fontWeight: 600, textDecoration: "none" }}>Request a custom quote</a>
              </div>
            ) : !hasAllInputs ? (
              <div style={{ marginTop: 14 }}>
                <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "rgba(255,255,255,0.85)" }}>Fill in your facility scope, then pick a service tier, frequency and billing plan to see your price.</p>
              </div>
            ) : (
              <>
                <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 2, fontSize: 13.5 }}>
                  <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.45)" }}>{tier} · {bookingLabel} · {displayFrequency}</div>
                  {est && <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.45)" }}>Estimated {est.hours} crew-hours per visit</div>}
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}><span style={{ color: "rgba(255,255,255,0.75)" }}>Price per visit</span><span>${money(standardPrice)}</span></div>
                </div>

                <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,0.12)", display: "flex", flexDirection: "column", gap: 6, fontSize: 13.5 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "rgba(255,255,255,0.75)" }}>Add-ons</span><span>${money(totalAddons)}</span></div>
                  {addons.length === 0 ? (
                    <p style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", margin: 0 }}>None selected</p>
                  ) : addons.map(name => (
                    <div key={name} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}><span style={{ color: "rgba(255,255,255,0.55)" }}>+ {name} — {addonOccurrences(name) === visitsCount ? (visitsCount === 1 ? "this visit" : `every visit ×${visitsCount}`) : addonOccurrences(name) === 1 ? "one-time" : `${addonOccurrences(name)} of ${visitsCount} visits`}</span><span style={{ color: "rgba(255,255,255,0.55)" }}>${money(addonTotal(name))}</span></div>
                  ))}
                </div>

                <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,0.12)", display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                  <span style={{ color: "rgba(255,255,255,0.75)" }}>{billedVisits !== visitsCount ? "Visits billed a month (52 weeks a year)" : "Number of visits"}</span>
                  <span>× {Math.round(billedVisits * 100) / 100}</span>
                </div>

                <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,0.12)", display: "flex", justifyContent: "space-between", fontSize: 13.5, fontWeight: 600 }}>
                  <span style={{ color: "#fff" }}>Total</span>
                  <span>${money(totalBeforeDiscount)}</span>
                </div>

                <div style={{ marginTop: 14, padding: "12px 14px", background: "rgba(158,230,168,0.10)", border: "1px solid rgba(158,230,168,0.35)", borderRadius: 6, display: "flex", flexDirection: "column", gap: 8, fontSize: 13.5 }}>
                  <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.6)", textTransform: "uppercase", letterSpacing: "0.06em" }}>Your discounts</div>
                  {booking === "One-time" ? (
                    <div style={{ color: "rgba(255,255,255,0.8)" }}>Recurring plan discount: none on a one-time clean. Plans save 5% (every 2 weeks), 7% (monthly), 10% (6 months) or 15% (12 months) on every visit.</div>
                  ) : (
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <span style={{ color: "#fff" }}>Recurring plan discount: {Math.round(appliedDiscountPct * 100)}% off every visit{discount > 0 ? " (−$" + money(discount) + " a visit)" : ""}</span>
                      <span style={{ color: "#9ee6a8", whiteSpace: "nowrap" }}>−${money(totalDiscountAmount)}</span>
                    </div>
                  )}
                  {newCustomerOffer && newCustomerOffer.total > 0 ? (
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <span style={{ color: "#fca5a5", fontWeight: 700 }}>⭐ New customer: 50% off your first visit (${money(perVisit - newCustomerOffer.total)} instead of ${money(perVisit)}, before tax)</span>
                      <span style={{ color: "#fca5a5", fontWeight: 700, whiteSpace: "nowrap" }}>−${money(newCustomerOffer.total)}</span>
                    </div>
                  ) : GPC_PRICING.newCustomerOfferActive() ? (
                    <div style={{ color: "#fca5a5", fontWeight: 600 }}>⭐ New customer 50% off the first visit applies to an every-2-weeks or monthly plan booked by Dec 7.</div>
                  ) : null}
                  <p style={{ fontSize: 11, color: "rgba(255,255,255,0.45)", fontStyle: "italic", margin: 0 }}>Discounts apply to the visit price only. Add-ons are never discounted.</p>
                </div>

                <div style={{ marginTop: 10, display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
                  <span style={{ color: "rgba(255,255,255,0.75)" }}>FL Sales Tax (6%)</span>
                  <span>${money(tax)}</span>
                </div>

                <div style={{ borderTop: "1px solid rgba(255,255,255,0.15)", marginTop: 16, paddingTop: 16 }}>
                  <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", margin: 0 }}>{booking === "One-time" ? `Final price — one-time visit` : months >= 1 ? `Monthly price — ${displayFrequency}` : `Price every 2 weeks — ${displayFrequency}`}</p>
                  <p style={{ fontSize: 40, fontWeight: 600, color: gold, margin: "6px 0 0" }}>${money(recurringWithTax)}{booking !== "One-time" && <span style={{ fontSize: 16, fontWeight: 400, color: "rgba(255,255,255,0.6)" }}>{months >= 1 ? " / month" : " / 2 weeks"}</span>}</p>
                  {booking !== "One-time" && visitsCount > 0 && (
                    <p style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", margin: "4px 0 0" }}>That's ${money(perVisit)} per visit{months >= 1 ? `, about ${(Math.round(cycleVisits * 100) / 100).toLocaleString("en-US")} visits a month (52 weeks a year)` : ` for ${visitsCount} visits`}{everyVisitAddons > 0 ? ", plus every-visit add-ons" : ""}, plus 6% sales tax.</p>
                  )}
                  {booking !== "One-time" && oneTimeAddons > 0 && (
                    <p style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", margin: "4px 0 0" }}>First {months >= 1 ? "month" : "bill"} ${money(firstBillWithTax)}, including ${money(oneTimeAddons * (1 + FL_TAX_RATE))} in one-time add-ons with tax.</p>
                  )}
                  {newCustomerOffer && newCustomerOffer.total > 0 && (
                    <p style={{ fontSize: 15, color: "#fca5a5", fontWeight: 700, margin: "6px 0 0" }}>First bill for a new customer: ${money(firstBillWithTax - newCustomerOffer.total * (1 + FL_TAX_RATE))} with tax, confirmed at booking.</p>
                  )}
                  {isTerm && (
                    <p style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", margin: "4px 0 0" }}>{months} monthly bills over {months >= 12 ? 52 : 26} weeks ({visitsCount} visits), starting on the date you pick. Term total ${money(totalWithTax)} with tax.</p>
                  )}
                  {booking !== "One-time" && !isTerm && (
                    <p style={{ fontSize: 12.5, color: "#9ee6a8", margin: "8px 0 0" }}>No contract. Cancel anytime, with no minimum term and no fee to end your plan.</p>
                  )}
                  {isTerm && (
                    <p style={{ fontSize: 12.5, color: "#9ee6a8", margin: "8px 0 0" }}>You can cancel early. The term discount is then settled against the visits done, as the Service Agreement explains.</p>
                  )}
                </div>

                {est && est.vsMarketPct > 0.02 && (
                  <p style={{ fontSize: 12, color: "#9ee6a8", margin: "10px 0 0" }}>
                    About {Math.round(est.vsMarketPct * 100)}% below the typical local rate for a facility like yours.
                  </p>
                )}
              </>
            )}
            {showReq && anyMissing && !specialPricing && (
              <p role="alert" style={{ fontSize: 13.5, fontWeight: 700, color: "#fca5a5", margin: "16px 0 0" }}>All fields are required except Unit and Notes. Please fill in the fields marked in red.</p>
            )}
            <button type="button" onClick={handleBookIt} style={{ display: "inline-block", marginTop: 18, background: gold, color: navy, fontWeight: 600, fontSize: 14, padding: "11px 20px", borderRadius: 3, border: "none", cursor: "pointer" }}>Book It</button>
            <p style={{ fontSize: 11.5, color: "rgba(255,255,255,0.5)", marginTop: 10 }}>Next, you'll pick a visit time. The new-customer offer is confirmed there.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
