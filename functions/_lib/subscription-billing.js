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
//   - Visits: per_visit_price × visits per cycle, every cycle.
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
export function cycleFor(months, visitsPerWeek) {
  if (months === 0.5) {
    return { interval: 'week', intervalCount: 2, visitsPerCycle: visitsPerWeek * 2 };
  }
  return { interval: 'month', intervalCount: 1, visitsPerCycle: visitsPerWeek * 4 };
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
  const { interval, intervalCount, visitsPerCycle } = cycleFor(months, visitsPerWeek);
  const taxRate = taxRateFor(booking.page);
  const recurring = { interval, interval_count: intervalCount };
  const name = (s) => String(s).slice(0, 250);

  const recurringItems = [];
  const oneTimeItems = [];

  const visitCents = cents(Number(booking.per_visit_price) * visitsPerCycle);
  if (!Number.isFinite(visitCents) || visitCents <= 0) return null;
  recurringItems.push({ name: description, unitCents: visitCents });

  for (const a of list(booking.addons)) {
    const unit = Number(a.unitPrice);
    const occ = Number(a.occurrences);
    const total = Number(a.total);
    if (!Number.isFinite(total) || total <= 0) continue;
    if (Number.isFinite(unit) && occ >= visitsCount) {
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
  const cycles = visitsCount / visitsPerCycle;
  return {
    interval, intervalCount, visitsPerCycle, taxRate, lineItems,
    recurringCents, oneTimeCents,
    firstInvoiceCents: recurringCents + oneTimeCents,
    // What the booking's own cycles bill in all (one cycle for a no-contract
    // plan, 6 or 12 for a committed one). Equals final_total to the cent or two.
    bookingCents: Math.round(recurringCents * cycles) + oneTimeCents,
  };
}
