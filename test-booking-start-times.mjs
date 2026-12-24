// Booking start times are every 4 hours and never between 8 PM and 8 AM:
// 8 AM, 12 PM and 4 PM. The server refuses any other time, and the booking
// and account pages offer only these, inside each day's business hours.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BOOKING_START_TIMES, isAllowedStartTime, VISIT_DURATION_MINUTES } from './functions/_lib/scheduling.js';

assert.deepEqual(BOOKING_START_TIMES, ['08:00', '12:00', '16:00']);
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
for (let i = 1; i < BOOKING_START_TIMES.length; i++) {
  assert.equal(toMin(BOOKING_START_TIMES[i]) - toMin(BOOKING_START_TIMES[i - 1]), 240, 'slots 4 hours apart');
}
for (const t of BOOKING_START_TIMES) {
  assert.ok(toMin(t) >= 8 * 60 && toMin(t) < 20 * 60, `${t} not between 8 PM and 8 AM`);
  assert.ok(toMin(t) + VISIT_DURATION_MINUTES <= 20 * 60, `${t} visit ends by 8 PM`);
  assert.equal(isAllowedStartTime(t), true);
}
for (const bad of ['06:00', '07:00', '09:00', '13:00', '20:00', '23:00', '00:00', '8:00', '08:00:00', '', null, undefined, 800, ['08:00']]) {
  assert.equal(isAllowedStartTime(bad), false, `${JSON.stringify(bad)} refused`);
}

// Both pages carry the same list and filter it by business hours.
for (const file of ['book.html', 'account.html']) {
  const src = fs.readFileSync(file, 'utf8');
  assert.ok(src.includes("const BOOKING_START_TIMES = ['08:00', '12:00', '16:00'];"), `${file}: same start times`);
  const start = src.indexOf('function timeSlots');
  const body = src.slice(start, src.indexOf('\n}\n', start) + 3);
  const helpers = file === 'book.html' ? "function timeToMinutes(s){const [h,m]=s.split(':').map(Number);return h*60+m;}" : '';
  const timeSlots = new Function(`const BOOKING_START_TIMES = ['08:00', '12:00', '16:00']; const VISIT_DURATION_MIN = 240; ${helpers}\n${body}\nreturn timeSlots;`)();
  assert.deepEqual(timeSlots('08:00', '20:00'), ['08:00', '12:00', '16:00'], `${file}: 8-8 day`);
  assert.deepEqual(timeSlots('06:00', '18:00'), ['08:00', '12:00'], `${file}: visit must end by closing`);
  assert.deepEqual(timeSlots('00:00', '23:59'), ['08:00', '12:00', '16:00'], `${file}: never overnight`);
  assert.deepEqual(timeSlots('09:00', '20:00'), ['12:00', '16:00'], `${file}: not before opening`);
}

// Both booking endpoints check the start time before saving.
for (const file of ['functions/api/bookings.js', 'functions/api/bookings/[id].js']) {
  const src = fs.readFileSync(file, 'utf8');
  assert.ok((src.match(/isAllowedStartTime/g) || []).length >= 2, `${file}: imports and checks start time`);
}
console.log('booking start times: all checks passed');
