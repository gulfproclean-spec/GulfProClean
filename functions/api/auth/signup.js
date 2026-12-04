import { neon } from '@neondatabase/serverless';
import { hashPassword, newSessionToken, hashToken, sessionCookie, sessionExpiry, isValidEmail } from '../../_lib/auth.js';
import { isFirstTimeCustomer } from '../../_lib/first-time.js';
import { checkRateLimit, clientIp } from '../../_lib/rate-limit.js';

export async function onRequestPost({ env, request }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: 'invalid json' }), { status: 400 });
  }
  const email = (body.email || '').trim().toLowerCase();
  const password = body.password || '';
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  if (!isValidEmail(email)) {
    return new Response(JSON.stringify({ error: 'enter a valid email address' }), { status: 400 });
  }
  if (password.length < 8) {
    return new Response(JSON.stringify({ error: 'password must be at least 8 characters' }), { status: 400 });
  }
  if (!env.DATABASE_URL) {
    return new Response(JSON.stringify({ error: 'Server is not configured (missing DATABASE_URL). Please contact us to complete your booking.' }), { status: 500 });
  }

  // Everything past this point can fail (bad connection string, DB
  // unreachable, etc.) — without this, an uncaught error here returns an
  // empty response body, which shows up client-side as a cryptic
  // "Unexpected end of JSON input" instead of a readable error.
  try {
    const sql = neon(env.DATABASE_URL);
    // Slows down scripted sign-ups (and the email lookups they allow):
    // at most 5 new accounts per IP per hour.
    if (!(await checkRateLimit(sql, `signup:customer:${clientIp(request)}`, 3600, 5))) {
      return new Response(JSON.stringify({ error: 'Too many sign-ups from this connection. Please try again later.' }), { status: 429 });
    }
    const existing = await sql`select id from customers where email = ${email}`;
    if (existing.length > 0) {
      return new Response(JSON.stringify({ error: 'an account with that email already exists' }), { status: 409 });
    }

    const { hash, salt } = await hashPassword(password);
    const rows = await sql`
      insert into customers (email, password_hash, password_salt)
      values (${email}, ${hash}, ${salt})
      returning id
    `;
    const customerId = rows[0].id;

    // The raw token goes to the browser as the session cookie; only its
    // SHA-256 hash is ever written to the database (see hashToken in
    // functions/_lib/auth.js).
    const token = newSessionToken();
    const tokenHash = await hashToken(token);
    await sql`insert into sessions (token_hash, customer_id, expires_at) values (${tokenHash}, ${customerId}, ${sessionExpiry()})`;

    // A brand-new account has no bookings of its own, so everything here
    // turns on the service address. Same helper the authoritative check in
    // functions/api/bookings.js uses, so the price previewed before payment
    // and the price actually charged cannot disagree.
    const isFirstTime = await isFirstTimeCustomer(sql, customerId, address);

    return new Response(JSON.stringify({ email, isFirstTime }), {
      status: 201,
      headers: { 'Content-Type': 'application/json', 'Set-Cookie': sessionCookie(token) },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message || 'Something went wrong creating your account.' }), { status: 500 });
  }
}
