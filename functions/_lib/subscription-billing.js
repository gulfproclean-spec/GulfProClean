// What a Monthly (subscription) booking is billed by Stripe, cycle by cycle.
//
// A Monthly booking used to be billed per_visit_price × visits per cycle and
// nothing else, so the 6% Florida sales tax on commercial work and every
// add-on the customer picked were shown on the quote but never collected.
// This builds the Stripe Checkout line items from the booking that
// functions/_lib/pricing.js priced, so the first invoice equals the booking's
// final_total and each renewal charges the same plan the customer saw.
//
// How each part bills:
//   - Visits: the plan's per-visit price × visits per cycle, every cycle. A
//     commercial monthly cycle is 52/12 weeks of visits (52 weeks a year).
//   - First-time 10%: on a no-contract plan (monthly or every 2 weeks) the
//     booking is the first bill, so the discount comes off that bill only,
//     as a one-time Stripe coupon; later bills charge the plan price. On a
//     6- or 12-month plan the booking covers the whole term, so it stays in
//     every bill of the term, as quoted.
//   - An add-on booked for every visit of the plan recurs with the visits:
//     unit price × visits per cycle, every cycle.
//   - Any other add-on (booked for some visits, or one-time) and any extra
//     add-on is billed once, on the first invoice.
//   - Sales tax is its own line at the booking's tax rate (6% commercial,
//     0% residential): one recurring line on the recurring charges and one
//     one-time line on the one-time charges.
// Over a 6- or 12-month plan, which bills monthly until its cancel_at, the
// cycles add up to the booking's final_total; on a no-contract monthly or
// every-2-weeks plan the booking covers one cycle, so the first invoice is
// the final_total and later cycles repeat the recurring part.

import { taxRateFor } from './pricing.js';

const MODEL = globalThis.GPC_PRICING;
const FIRST_TIME_PCT = 0.10;

const cents = (dollars) => Math.round(Number(dollars) * 100);

// Visits-per-week is not stored directly, but it's exactly recoverable from
// how functions/_lib/pricing.js computed visits_count in the first place:
// visitsPerWeek * monthsVal * 4 for every Monthly booking, residential or
// commercial (see computeBookingPricing).
export function visitsPerWeekOf(booking) {
  const months = Number(booking.months);
  const visits = Number(booking.visits_count);
  if (!Number.isFinite(months) || months <= 0 || !Number.isFinite(visits)) return null;
  return visits / (months * 4);
}

// Biweekly (0.5mo) bills every 2 weeks; every other plan bills monthly,
// including the 6- and 12-month plans (cancel_at ends those at term).
// visitsPerCycle is the visits one bill pays for (pricing-model.js).
export function cycleFor(months, visitsPerWeek, page) {
  const visitsPerCycle = MODEL.billedVisitsPerCycle(page, months, visitsPerWeek);
  if (months === 0.5) return { interval: 'week', intervalCount: 2, visitsPerCycle };
  return { interval: 'month', intervalCount: 1, visitsPerCycle };
}

function list(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try { const v = JSON.parse(value); return Array.isArray(v) ? v : []; } catch { return []; }
  }
  return [];
}

// Returns null when the booking can't be billed as a subscription.
export function subscriptionBilling(booking, description) {
  const months = Number(booking.months);
  const visitsCount = Number(booking.visits_count);
  const visitsPerWeek = visitsPerWeekOf(booking);
  if (!visitsPerWeek || visitsPerWeek <= 0) return null;
  const { interval, intervalCount, visitsPerCycle } = cycleFor(months, visitsPerWeek, booking.page);
  const openPlan = months === 0.5 || months === 1;
  const taxRate = taxRateFor(booking.page);
  const recurring = { interval, interval_count: intervalCount };
  const name = (s) => String(s).slice(0, 250);

  const recurringItems = [];
  const oneTimeItems = [];

  // per_visit_price has the first-time 10% in it. A no-contract plan bills
  // the plan price every cycle and takes the 10% off the first bill only.
  const standard = Number(booking.after_frequency_price);
  const firstTime = !!booking.is_first_time && Number.isFinite(standard) && standard > 0;
  const perVisit = Number(booking.per_visit_price) + (openPlan && firstTime ? FIRST_TIME_PCT * standard : 0);
  const visitCents = cents(perVisit * visitsPerCycle);
  if (!Number.isFinite(visitCents) || visitCents <= 0) return null;
  recurringItems.push({ name: description, unitCents: visitCents });

  for (const a of list(booking.addons)) {
    const unit = Number(a.unitPrice);
    const occ = Number(a.occurrences);
    const total = Number(a.total);
    if (!Number.isFinite(total) || total <= 0) continue;
    if (Number.isFinite(unit) && (a.everyVisit || occ >= visitsCount)) {
      recurringItems.push({ name: `${a.name} (every visit)`, unitCents: cents(unit * visitsPerCycle) });
    } else {
      oneTimeItems.push({ name: `${a.name} (one-time)`, unitCents: cents(total) });
    }
  }
  for (const a of list(booking.extra_addons)) {
    const total = Number(a.total);
    if (Number.isFinite(total) && total > 0) oneTimeItems.push({ name: `${a.name} (one-time)`, unitCents: cents(total) });
  }

  const sum = (items) => items.reduce((s, i) => s + i.unitCents, 0);
  const recurringSubtotal = sum(recurringItems);
  const oneTimeSubtotal = sum(oneTimeItems);
  const recurringTax = Math.round(recurringSubtotal * taxRate);
  const oneTimeTax = Math.round(oneTimeSubtotal * taxRate);
  const taxLabel = `Florida sales tax (${Math.round(taxRate * 100)}%)`;
  if (recurringTax > 0) recurringItems.push({ name: taxLabel, unitCents: recurringTax });
  if (oneTimeTax > 0) oneTimeItems.push({ name: `${taxLabel}, one-time items`, unitCents: oneTimeTax });

  const lineItems = [
    ...recurringItems.map(i => ({ quantity: 1, price_data: { currency: 'usd', unit_amount: i.unitCents, recurring, product_data: { name: name(i.name) } } })),
    ...oneTimeItems.map(i => ({ quantity: 1, price_data: { currency: 'usd', unit_amount: i.unitCents, product_data: { name: name(i.name) } } })),
  ];
  const recurringCents = recurringSubtotal + recurringTax;
  const oneTimeCents = oneTimeSubtotal + oneTimeTax;
  // The first bill's first-time discount, with the tax it saves.
  const firstTimeCreditCents = openPlan && firstTime
    ? Math.round(cents(FIRST_TIME_PCT * standard * visitsPerCycle) * (1 + taxRate)) : 0;
  const firstInvoiceCents = recurringCents + oneTimeCents - firstTimeCreditCents;
  // Cycles the booking itself covers: one for a no-contract plan, 6 or 12
  // for a committed one. Their bills add up to final_total to a few cents.
  const cycles = openPlan ? 1 : visitsCount / (visitsPerWeek * 4);
  return {
    interval, intervalCount, visitsPerCycle, taxRate, lineItems,
    recurringCents, oneTimeCents, firstTimeCreditCents, firstInvoiceCents,
    bookingCents: openPlan ? firstInvoiceCents : Math.round(recurringCents * cycles) + oneTimeCents,
  };
}
