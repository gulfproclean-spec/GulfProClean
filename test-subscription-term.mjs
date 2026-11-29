// 6- and 12-month terms: 26 or 52 weeks from the requested start date, and
// billing that stops after exactly 6 or 12 monthly bills.
//   node test-subscription-term.mjs
import { termEndDate, billingEndAfter, isTermPlan } from './functions/_lib/subscription-term.js';

let checks = 0;
const failures = [];
const ok = (cond, msg) => { checks++; if (!cond) failures.push(msg); };

ok(termEndDate('2026-12-07', 6) === '2027-06-07', '6-month term is 26 weeks');
ok(termEndDate('2026-12-07', 12) === '2027-12-06', '12-month term is 52 weeks');
ok(termEndDate('2027-02-28T00:00:00', 6) === '2027-08-29', 'term from a timestamp');
ok(termEndDate(null, 6) === null && termEndDate('2026-12-07', 1) === null, 'no term without a start or for a monthly plan');
ok(isTermPlan(6) && isTermPlan('12') && !isTermPlan(1) && !isTermPlan(0.5), 'which plans are terms');

// Billing ends exactly N billing months after the first bill, on Stripe's
// monthly steps (same day and time, clamped to the month's last day).
const at = (s) => Math.floor(Date.parse(s) / 1000);
const iso = (t) => new Date(t * 1000).toISOString();
ok(iso(billingEndAfter(at('2026-12-07T15:30:00Z'), 12)) === '2027-12-07T15:30:00.000Z', '12 bills from Dec 7');
ok(iso(billingEndAfter(at('2026-12-07T15:30:00Z'), 6)) === '2027-06-07T15:30:00.000Z', '6 bills from Dec 7');
ok(iso(billingEndAfter(at('2027-01-31T10:00:00Z'), 1)) === '2027-02-28T10:00:00.000Z', 'Jan 31 + 1 month clamps to Feb 28');
ok(iso(billingEndAfter(at('2027-08-31T10:00:00Z'), 6)) === '2028-02-29T10:00:00.000Z', 'Aug 31 + 6 months clamps to leap Feb 29');
ok(iso(billingEndAfter(at('2027-03-31T10:00:00Z'), 12)) === '2028-03-31T10:00:00.000Z', 'Mar 31 + 12 months keeps the 31st');
for (let d = 0; d < 400; d++) {
  const anchor = at('2026-11-01T12:00:00Z') + d * 86400;
  for (const m of [6, 12]) {
    const end = billingEndAfter(anchor, m);
    const days = (end - anchor) / 86400;
    ok(days >= (m === 6 ? 181 : 365) && days <= (m === 6 ? 184 : 366), `${iso(anchor)} + ${m}: ${days} days`);
  }
}

console.log(`${checks} checks`);
if (failures.length) {
  console.error(`\nFAILED (${failures.length}):`);
  failures.slice(0, 25).forEach(x => console.error('  ' + x));
  process.exit(1);
}
console.log('PASS — terms run 26 or 52 weeks; billing stops after 6 or 12 monthly bills');
