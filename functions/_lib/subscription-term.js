// 6- and 12-month plans: when the term runs and when its billing stops.
//
// The term is counted in weeks on a 52-week year: 26 weeks for 6 months and
// 52 weeks for 12, starting on the first service date the client requests
// (bookings.scheduled_date). Those are the visits the plan schedules and
// prices (pricing-model.js scheduledVisits).
//
// Billing is 6 or 12 monthly bills. Stripe Checkout can't set an end date on
// the subscription it creates, so once checkout completes the webhook sets
// cancel_at on the subscription to exactly 6 or 12 billing months after its
// first bill. Ending on a billing boundary means no extra partial bill.

export const TERM_WEEKS = { 6: 26, 12: 52 };
const DAY_MS = 24 * 60 * 60 * 1000;

export function isTermPlan(months) {
  return Number(months) in TERM_WEEKS;
}

// The day the service term ends: start + 26 or 52 weeks, as YYYY-MM-DD.
export function termEndDate(startDate, months) {
  const weeks = TERM_WEEKS[Number(months)];
  if (!weeks || !startDate) return null;
  const start = new Date(`${String(startDate).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return null;
  return new Date(start.getTime() + weeks * 7 * DAY_MS).toISOString().slice(0, 10);
}

// `months` calendar months after a Stripe billing anchor (unix seconds),
// keeping the anchor's day and time and clamping to the month's last day,
// which is how Stripe steps a monthly billing period.
export function billingEndAfter(anchorSeconds, months) {
  const a = new Date(Number(anchorSeconds) * 1000);
  if (Number.isNaN(a.getTime())) return null;
  const y = a.getUTCFullYear(), m = a.getUTCMonth() + Number(months);
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const end = Date.UTC(y, m, Math.min(a.getUTCDate(), lastDay), a.getUTCHours(), a.getUTCMinutes(), a.getUTCSeconds());
  return Math.floor(end / 1000);
}
