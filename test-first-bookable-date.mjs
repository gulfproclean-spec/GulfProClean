// Visits start December 8, 2026: the server rejects earlier dates and the
// booking and account pages never offer them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FIRST_BOOKABLE_DATE, isBeforeFirstBookableDate } from './functions/_lib/scheduling.js';

assert.equal(FIRST_BOOKABLE_DATE, '2026-12-08');
assert.equal(isBeforeFirstBookableDate('2026-12-02'), true);
assert.equal(isBeforeFirstBookableDate('2026-12-07'), true);
assert.equal(isBeforeFirstBookableDate('2026-12-08'), false);
assert.equal(isBeforeFirstBookableDate('2026-12-09'), false);
assert.equal(isBeforeFirstBookableDate('2027-01-05'), false);

// Run each page's nextAvailableDays with today's real clock and an
// every-day-open schedule: the first day offered is never before Dec 8.
const sched = Object.fromEntries(['sun','mon','tue','wed','thu','fri','sat'].map(k => [k, { enabled: true, start: '08:00', end: '18:00' }]));
for (const file of ['book.html', 'account.html']) {
  const src = fs.readFileSync(file, 'utf8');
  const start = src.indexOf('const FIRST_BOOKABLE_DAY');
  const end = src.indexOf('\n}\n', src.indexOf('function nextAvailableDays')) + 3;
  assert.ok(start > 0 && end > start, `${file}: nextAvailableDays block found`);
  const fn = new Function('DAY_KEYS', src.slice(start, end) + '\nreturn nextAvailableDays;')(['sun','mon','tue','wed','thu','fri','sat']);
  const days = fn(sched, 14);
  assert.equal(days.length, 14, `${file}: 14 days offered`);
  for (const d of days) assert.ok(d.date >= new Date(2026, 11, 8), `${file}: ${d.date.toDateString()} is Dec 8 or later`);
  const tomorrow = new Date(); tomorrow.setHours(0, 0, 0, 0); tomorrow.setDate(tomorrow.getDate() + 1);
  const expectFirst = tomorrow < new Date(2026, 11, 8) ? new Date(2026, 11, 8) : tomorrow;
  assert.equal(days[0].date.toDateString(), expectFirst.toDateString(), `${file}: first day offered`);
}

// Both booking endpoints check the date before saving.
for (const file of ['functions/api/bookings.js', 'functions/api/bookings/[id].js']) {
  const src = fs.readFileSync(file, 'utf8');
  assert.match(src, /isBeforeFirstBookableDate/, `${file}: checks first bookable date`);
}
console.log('first bookable date: all checks passed');
