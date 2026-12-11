import { neon } from '@neondatabase/serverless';
import { getCustomerFromSession } from '../_lib/auth.js';
import { computeBookingPricing, PricingError } from '../_lib/pricing.js';
import { isFirstTimeCustomer } from '../_lib/first-time.js';
import { getBookedSlots, findSlotConflict, isBeforeFirstBookableDate, isAllowedStartTime } from '../_lib/scheduling.js';
import { pickAutoAssignEmployee } from '../_lib/assignment.js';
import { checkRateLimit, clientIp } from '../_lib/rate-limit.js';

const PAGES = new Set(['residential', 'commercial']);

export async function onRequestPost({ env, request }) {
  const sql = neon(env.DATABASE_URL);

  // Basic spam/abuse guard on booking submission: at most 10 per IP per
  // 10-minute window. See functions/_lib/rate-limit.js for why this is
  // database-backed rather than KV-backed.
  const allowed = await checkRateLimit(sql, `booking:${clientIp(request)}`, 600, 10);
  if (!allowed) {
    return new Response(JSON.stringify({ error: 'Too many booking attempts. Please try again in a few minutes.' }), { status: 429 });
  }

  const customer = await getCustomerFromSession(sql, request);
  if (!customer) {
    return new Response(JSON.stringify({ error: 'not logged in' }), { status: 401 });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: 'invalid json' }), { status: 400 });
  }
  const {
    page, notes, tier, bookingType, months, frequency,
    sqft, areas, propertyType, occupancy, hardFloorPct,
    bedrooms, fullBaths, halfBaths, kitchens, livingAreas, pets, condition, lastCleaned, levels, propertyUse, linens,
    restrooms, breakRooms, offices, entrances, afterHours,
    addons, addonsApplied, extraAddons, scheduledDate, scheduledTime, visitDates,
    firstName, lastName, phone, addressLine1, unit, city, state, zip,
    billingName, billingAddress, agreementAccepted,
  } = body;

  // Everything past this point can fail in ways that aren't already turned
  // into a clean 4xx JSON response (a DB error, a bug in a helper, etc).
  // Without this, an uncaught error here returns an empty/HTML response
  // body, which shows up client-side as a cryptic "Unexpected token '<' ...
  // is not valid JSON" instead of a readable error — see
  // functions/api/auth/signup.js for the same guard, same reasoning.
  try {
    return await createBooking({ env, sql, customer, body: {
      page, notes, tier, bookingType, months, frequency,
      sqft, areas, propertyType, occupancy, hardFloorPct,
      bedrooms, fullBaths, halfBaths, kitchens, livingAreas, pets, condition, lastCleaned, levels, propertyUse, linens,
      restrooms, breakRooms, offices, entrances, afterHours,
      addons, addonsApplied, extraAddons, scheduledDate, scheduledTime, visitDates,
      firstName, lastName, phone, addressLine1, unit, city, state, zip,
      billingName, billingAddress, agreementAccepted,
    } });
  } catch (e) {
    if (e instanceof PricingError) {
      return new Response(JSON.stringify({ error: e.message }), { status: 400 });
    }
    return new Response(JSON.stringify({ error: e.message || 'Something went wrong creating your booking.' }), { status: 500 });
  }
}

async function createBooking({ env, sql, customer, body }) {
  const {
    page, notes, tier, bookingType, months, frequency,
    sqft, areas, propertyType, occupancy, hardFloorPct,
    bedrooms, fullBaths, halfBaths, kitchens, livingAreas, pets, condition, lastCleaned, levels, propertyUse, linens,
    restrooms, breakRooms, offices, entrances, afterHours,
    addons, addonsApplied, extraAddons, scheduledDate, scheduledTime, visitDates,
    firstName, lastName, phone, addressLine1, unit, city, state, zip,
    billingName, billingAddress, agreementAccepted,
  } = body;

  const requiredStrings = { firstName, lastName, phone, addressLine1, city, state, zip };
  const missing = Object.entries(requiredStrings).filter(([, v]) => typeof v !== 'string' || !v.trim());
  // frequency ("N visits weekly") only means something for a recurring
  // booking — the client deliberately leaves it blank for One-time (see
  // residential-sections.jsx/commercial-sections.jsx's hasAllInputs), so
  // requiring it unconditionally here rejected every one-time booking with
  // this same generic message before it ever reached pricing.
  if (!PAGES.has(page) || !tier || !bookingType || (bookingType !== 'One-time' && !frequency) || missing.length > 0) {
    return new Response(JSON.stringify({ error: 'Please fill in all required fields (name, phone, and full address).' }), { status: 400 });
  }
  const unitVal = typeof unit === 'string' ? unit.trim() : '';
  if (agreementAccepted !== true) {
    return new Response(JSON.stringify({ error: 'You must agree to the Service Agreement to book.' }), { status: 400 });
  }
  if (!/^[A-Za-z]{2}$/.test(state)) {
    return new Response(JSON.stringify({ error: 'Invalid state.' }), { status: 400 });
  }
  if (!/^\d{5}(-\d{4})?$/.test(zip.trim())) {
    return new Response(JSON.stringify({ error: 'Invalid zip code.' }), { status: 400 });
  }
  const address = [addressLine1.trim(), unitVal, `${city.trim()}, ${state.toUpperCase()} ${zip.trim()}`].filter(Boolean).join(', ');
  // billingName/billingAddress are null when the client chose "same as
  // [customer name]"/"same as service address"; otherwise billingAddress is
  // a pre-formatted string built the same way as `address`.
  const billingNameVal = typeof billingName === 'string' && billingName.trim() ? billingName.trim() : null;
  const billingAddressVal = typeof billingAddress === 'string' && billingAddress.trim() ? billingAddress.trim() : null;

  // First-time-customer discount eligibility: checked against both the
  // account and the service address, so a new account at an address we have
  // already cleaned is not a first-time customer even though the email is
  // new. This is the authoritative check — the pre-payment estimate on
  // book.html mirrors it via signup/login, but this is what actually gets
  // charged. Both go through the same helper so they cannot disagree.
  const isFirstTime = await isFirstTimeCustomer(sql, customer.id, address);

  // Price is derived entirely server-side from raw selections — nothing
  // computed by the browser is trusted here. See functions/_lib/pricing.js.
  let pricing;
  try {
    pricing = await computeBookingPricing(sql, {
      page, tier, booking: bookingType, months, frequency,
      sqft, areas, propertyType, occupancy, hardFloorPct,
      bedrooms, fullBaths, halfBaths, kitchens, livingAreas, pets, condition, lastCleaned, levels, propertyUse, linens,
      restrooms, breakRooms, offices, entrances, afterHours,
      addons: Array.isArray(addons) ? addons.map(a => ({ name: a && a.name, occurrences: a && a.occurrences })) : [],
      extraAddons: Array.isArray(extraAddons) ? extraAddons.map(e => ({ name: e && e.name })) : [],
    }, isFirstTime);
  } catch (e) {
    if (e instanceof PricingError) {
      return new Response(JSON.stringify({ error: e.message }), { status: 400 });
    }
    throw e;
  }

  const purchasedAddonNames = new Set(pricing.resolvedAddons.map(a => a.name));
  const appliedAddons = (Array.isArray(addonsApplied) ? addonsApplied : []).filter(n => typeof n === 'string');
  if (appliedAddons.some(name => !purchasedAddonNames.has(name))) {
    return new Response(JSON.stringify({ error: 'add-ons applied to this visit must be ones you paid for' }), { status: 400 });
  }

  // visitDates is optional — only present when the customer chose to pick
  // each visit's date individually instead of one recurring day/time. When
  // present, it must cover every visit actually paid for (server-computed
  // pricing.visitsCount, not whatever the client claims).
  let visitDatesVal = null;
  if (visitDates != null) {
    const isValidEntry = (v) => v && typeof v.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date) && typeof v.time === 'string' && v.time;
    if (!Array.isArray(visitDates) || visitDates.length !== pricing.visitsCount || !visitDates.every(isValidEntry)) {
      return new Response(JSON.stringify({ error: 'Please choose a valid date and time for every visit.' }), { status: 400 });
    }
    visitDatesVal = visitDates.map(v => ({ date: v.date, time: v.time }));
  }
  if (typeof scheduledDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate) || typeof scheduledTime !== 'string' || !scheduledTime) {
    return new Response(JSON.stringify({ error: 'Please choose a date and time for your first visit.' }), { status: 400 });
  }

  // Start times are every 4 hours (8 AM, 12 PM, 4 PM), never 8 PM to 8 AM.
  if (![scheduledTime, ...(visitDatesVal || []).map(v => v.time)].every(isAllowedStartTime)) {
    return new Response(JSON.stringify({ error: 'Please pick one of the offered start times: 8 AM, 12 PM or 4 PM.' }), { status: 400 });
  }

  // Days before December 8 are fully booked.
  if ([scheduledDate, ...(visitDatesVal || []).map(v => v.date)].some(isBeforeFirstBookableDate)) {
    return new Response(JSON.stringify({ error: 'That day is fully booked. The next open day is December 8. Please choose December 8 or later.' }), { status: 400 });
  }

  // Authoritative double-booking guard: every slot this booking would
  // occupy (the first visit, plus every entry in visitDatesVal) must be
  // free of any other non-canceled booking. A slot holds from the moment a
  // booking row is created, not just once it's paid.
  const wantedSlots = [{ date: scheduledDate, time: scheduledTime }, ...(visitDatesVal || [])];
  const bookedSlots = await getBookedSlots(sql);
  const conflict = findSlotConflict(bookedSlots, wantedSlots);
  if (conflict) {
    return new Response(JSON.stringify({ error: `The ${conflict.time} slot on ${conflict.date} was just booked by someone else — please pick another time.` }), { status: 409 });
  }

  // Auto-assign to whoever on the crew has the lightest load on this date.
  // The office can move the job to anyone else, anytime, from admin.html —
  // this just means no booking sits unassigned waiting on a person.
  const assignedEmployee = await pickAutoAssignEmployee(sql, scheduledDate);

  const monthsVal = bookingType === 'Monthly' ? (Number(months) || 1) : 1;
  // Persist every raw input the pricing engine consumes, so a booking can be
  // re-priced later (add-ons, plan changes) from exactly what was quoted.
  const pricingInput = page === 'residential'
    ? { sqft, bedrooms, fullBaths, halfBaths, kitchens, livingAreas,
        pets, condition, lastCleaned, levels, occupancy,
        // The value the server priced with ("Home" when none was sent).
        propertyUse: pricing.propertyUse, linens: pricing.linens }
    : { sqft, restrooms, breakRooms, offices, entrances, areas,
        propertyType, occupancy, hardFloorPct, afterHours };
  // Server-priced, not client input: the new-customer 50% off the first
  // visit, in pre-tax dollars (0 when it doesn't apply). Its presence marks a
  // booking priced with the first-visit model, which billing, refunds and
  // plan changes read (functions/_lib/subscription-billing.js).
  pricingInput.first_visit_discount = pricing.firstVisitDiscount;

  // after_frequency_price stores the One-Time/Standard Service Price
  // (pricing.standardPrice), not the pre-surcharge base rate — it's the
  // refund-reconciliation reference per the service agreement, and every
  // subscription discount is computed as a percentage off it.
  const rows = await sql`
    insert into bookings (
      customer_id, page, address, billing_name, billing_address, notes, tier, booking_type, months, frequency,
      addons, addons_applied, extra_addons, visits_count, gross_total, final_total, is_first_time,
      scheduled_date, scheduled_time, visit_dates, payment_status, pricing_input,
      first_name, last_name, phone, address_line1, unit, city, state, zip,
      per_visit_price, after_frequency_price, agreement_accepted_at,
      assigned_employee_id, assigned_at
    ) values (
      ${customer.id}, ${page}, ${address}, ${billingNameVal}, ${billingAddressVal}, ${notes || null}, ${tier}, ${bookingType}, ${monthsVal}, ${frequency},
      ${JSON.stringify(pricing.resolvedAddons)}::jsonb, ${JSON.stringify(appliedAddons)}::jsonb, ${JSON.stringify(pricing.resolvedExtraAddons)}::jsonb,
      ${pricing.visitsCount}, ${pricing.grossTotal}, ${pricing.finalTotal}, ${isFirstTime},
      ${scheduledDate || null}, ${scheduledTime || null}, ${visitDatesVal ? JSON.stringify(visitDatesVal) : null}::jsonb, 'unpaid', ${JSON.stringify(pricingInput)}::jsonb,
      ${firstName.trim()}, ${lastName.trim()}, ${phone.trim()}, ${addressLine1.trim()}, ${unitVal || null}, ${city.trim()}, ${state.toUpperCase()}, ${zip.trim()},
      ${pricing.perVisit}, ${pricing.standardPrice}, now(),
      ${assignedEmployee ? assignedEmployee.id : null}, ${assignedEmployee ? new Date().toISOString() : null}
    )
    returning id
  `;

  // Keep the customer record's service address, contact info, and billing
  // name/address in sync with their most recent booking, so the account
  // itself carries this info independent of any single booking (e.g. for
  // account management or pre-filling a future booking).
  await sql`
    update customers set
      first_name = ${firstName.trim()}, last_name = ${lastName.trim()}, phone = ${phone.trim()},
      address_line1 = ${addressLine1.trim()}, unit = ${unitVal || null}, city = ${city.trim()},
      state = ${state.toUpperCase()}, zip = ${zip.trim()}, address = ${address},
      billing_name = ${billingNameVal}, billing_address = ${billingAddressVal}
    where id = ${customer.id}
  `;

  return new Response(JSON.stringify({
    ok: true, id: rows[0].id, isFirstTime,
    finalTotal: pricing.finalTotal, grossTotal: pricing.grossTotal, visitsCount: pricing.visitsCount,
    assignedEmployeeId: assignedEmployee ? assignedEmployee.id : null,
    assignedEmployeeName: assignedEmployee ? assignedEmployee.name : null,
  }), {
    status: 201,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function onRequestGet({ env, request }) {
  const sql = neon(env.DATABASE_URL);
  const customer = await getCustomerFromSession(sql, request);
  if (!customer) {
    return new Response(JSON.stringify({ error: 'not logged in' }), { status: 401 });
  }
  const rows = await sql`
    select id, page, address, tier, booking_type, months, frequency, addons, addons_applied, extra_addons, visits_count, final_total, scheduled_date, scheduled_time, visit_dates, payment_status, canceled_at, first_name, last_name, phone, created_at, stripe_subscription_id, subscription_status,
      pricing_input->>'propertyUse' as property_use, pricing_input->>'linens' as linens
    from bookings where customer_id = ${customer.id} order by created_at desc
  `;
  return new Response(JSON.stringify({ bookings: rows }), { headers: { 'Content-Type': 'application/json' } });
}
