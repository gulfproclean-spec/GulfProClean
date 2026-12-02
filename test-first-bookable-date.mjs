// Days before December 8, 2026 are fully booked: the server rejects them and
// the booking and account pages show them as Booked with no times.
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
  assert.equal(days.length, 14, `${file}: 14 days shown`);
  const tomorrow = new Date(); tomorrow.setHours(0, 0, 0, 0); tomorrow.setDate(tomorrow.getDate() + 1);
  assert.equal(days[0].date.toDateString(), tomorrow.toDateString(), `${file}: picker starts tomorrow`);
  // availableTimeSlots gives no times before Dec 8, so those days show as Booked.
  const slotsStart = src.indexOf('function availableTimeSlots');
  const slotsBody = src.slice(slotsStart, src.indexOf('\n}\n', slotsStart) + 3);
  assert.match(slotsBody, /if \(date < FIRST_BOOKABLE_DAY\) return \[\];/, `${file}: no times before Dec 8`);
  assert.ok(src.includes(`hasSlots ? '' : '<br><span class="day-booked">Booked</span>'`), `${file}: days with no times say Booked`);
}

// Both booking endpoints check the date before saving.
for (const file of ['functions/api/bookings.js', 'functions/api/bookings/[id].js']) {
  const src = fs.readFileSync(file, 'utf8');
  assert.match(src, /isBeforeFirstBookableDate/, `${file}: checks first bookable date`);
}
console.log('first bookable date: all checks passed');
