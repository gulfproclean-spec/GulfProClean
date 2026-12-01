import { neon } from '@neondatabase/serverless';
import { getCustomerFromSession } from '../../../_lib/auth.js';
import { stripeRequest } from '../../../_lib/stripe.js';
import { getOrCreateStripeCustomer } from '../../../_lib/stripe-customer.js';
import { subscriptionBilling } from '../../../_lib/subscription-billing.js';

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}

// 6- and 12-month plans bill 6 or 12 monthly bills. Checkout can't set an
// end date on the subscription it creates, so the Stripe webhook sets
// cancel_at once checkout completes (see functions/_lib/subscription-term.js).

export async function onRequestPost(context) {
  // A handful of steps below (the initial booking lookup chief among them)
  // weren't wrapped in their own try/catch and could throw straight past
  // this function, which Cloudflare turns into an HTML error page instead
  // of JSON — the client then fails with a cryptic "Unexpected token '<' ...
  // is not valid JSON" instead of a readable error. Same guard, same
  // reasoning as functions/api/bookings.js and functions/api/auth/signup.js.
  try {
    return await startCheckout(context);
  } catch (e) {
    return json({ error: e.message || 'Could not start checkout' }, 500);
  }
}

async function startCheckout({ env, request, params }) {
  if (!env.STRIPE_SECRET_KEY) {
    return json({ error: 'Payments are not configured yet. Please contact us to complete your booking.' }, 500);
  }
  const sql = neon(env.DATABASE_URL);
  const customer = await getCustomerFromSession(sql, request);
  if (!customer) {
    return json({ error: 'not logged in' }, 401);
  }

  const rows = await sql`select * from bookings where id = ${params.id}`;
  if (rows.length === 0) {
    return json({ error: 'booking not found' }, 404);
  }
  const booking = rows[0];
  if (booking.customer_id !== customer.id) {
    return json({ error: 'not your booking' }, 403);
  }
  if (booking.payment_status === 'paid') {
    return json({ error: 'this booking is already paid' }, 400);
  }

  const origin = new URL(request.url).origin;
  const description = `${booking.tier} ${booking.page === 'residential' ? 'residential' : 'commercial'} cleaning — ${booking.address}`;
  const successUrl = `${origin}/book.html?bookingId=${booking.id}&session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${origin}/book.html?bookingId=${booking.id}&canceled=1`;

  let session;

  if (booking.booking_type === 'Monthly') {
    const months = Number(booking.months);
    // Visits, add-ons and sales tax, as priced on the booking. The first
    // invoice is the booking's final_total; see subscription-billing.js.
    const billing = subscriptionBilling(booking, description);
    if (!billing) {
      return json({ error: 'invalid booking total' }, 400);
    }

    let stripeCustomerId;
    try {
      stripeCustomerId = await getOrCreateStripeCustomer(sql, env, customer.id);
    } catch (e) {
      return json({ error: e.message || 'Could not set up billing' }, 502);
    }

    // The new-customer 50% off the first visit (or, on older bookings, the
    // first-time 10% or a commercial first-month 10%): off the first bill
    // only, as a single-use coupon, so later bills charge the plan price.
    let discounts;
    if (billing.firstTimeCreditCents > 0) {
      try {
        const coupon = await stripeRequest(env, 'POST', 'coupons', {
          amount_off: billing.firstTimeCreditCents,
          currency: 'usd',
          duration: 'once',
          max_redemptions: 1,
          name: billing.discountKind === 'first-visit' ? 'New customer, 50% off your first visit'
            : billing.firstMonthModel ? '10% off your first month' : 'First-time customer, 10% off first bill',
          metadata: { booking_id: booking.id },
        });
        discounts = [{ coupon: coupon.id }];
      } catch (e) {
        return json({ error: e.message || 'Could not start checkout' }, 502);
      }
    }

    try {
      session = await stripeRequest(env, 'POST', 'checkout/sessions', {
        mode: 'subscription',
        client_reference_id: booking.id,
        customer: stripeCustomerId,
        success_url: successUrl,
        cancel_url: cancelUrl,
        line_items: billing.lineItems,
        ...(discounts ? { discounts } : {}),
        subscription_data: {
          metadata: { booking_id: booking.id, term_months: String(months) },
        },
      });
    } catch (e) {
      return json({ error: e.message || 'Could not start checkout' }, 502);
    }
  } else {
    const amountCents = Math.round(Number(booking.final_total) * 100);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      return json({ error: 'invalid booking total' }, 400);
    }
    try {
      session = await stripeRequest(env, 'POST', 'checkout/sessions', {
        mode: 'payment',
        client_reference_id: booking.id,
        customer_email: customer.email,
        success_url: successUrl,
        cancel_url: cancelUrl,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: amountCents,
            product_data: { name: description.slice(0, 250) },
          },
        }],
      });
    } catch (e) {
      return json({ error: e.message || 'Could not start checkout' }, 502);
    }
  }

  await sql`update bookings set stripe_checkout_session_id = ${session.id} where id = ${booking.id}`;

  return json({ url: session.url });
}
