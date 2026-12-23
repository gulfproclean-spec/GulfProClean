# Gulf ProClean

Marketing site (residential + commercial cleaning) with a Neon-Postgres
backend: a small CMS for page copy, a live quote calculator, real customer
accounts, online booking with a reschedule flow, and admin-configurable
business hours.

## Structure

- `index.html` — the front door: pick residential or commercial
- `residential.html`, `commercial.html` — the overview page for each side (hero, what we clean, and an index of the section pages)
- `residential-{tiers,plans,addons,quote,home-os}.html`, `commercial-{tiers,plans,addons,quote}.html` — **one section per page.** These used to be sections of a single long scroll; each is now its own page with its own title, description and `<h1>`
- `gulfproclean-shared.jsx` — nav, hero, services, quote, reveal, the data hooks, and the `SectionPage` / `SectionPager` / `SectionIndex` chrome shared by both sides
- `residential-sections.jsx`, `commercial-sections.jsx` — the sections themselves (service tiers, plans, add-ons, calculator, and the residential Home Operating System)
- `careers.html`, `careers-job.html`, `apply.html`, `careers-process.html`, `onboarding.html` — hiring (see **Hiring** below)
- `prerender.mjs`, `test-prerender.mjs` — the ready-to-read copy of each React page and its checks (see **Ready-to-read copies and page addresses** below)
- `vendors.html`, `vendors-bid.html` — the subcontractor bench (see **Vendors** below)
- `careers-data.js`, `vendors-data.js` — open roles and trade/licensing data, each the single source for its pages
- `site-chrome.js`, `site-pages.css` — nav/footer and styling for the plain-HTML pages
- `social-links.js` — the one list of social and review profiles (Facebook, Instagram, TikTok, YouTube, Google, Yelp, Nextdoor) and the "Follow Gulf ProClean" block every footer, the home page and the contact page render from it. Edit a profile link here only
- `docs/voice-agent/` + `functions/api/voice/lead.js` — the AI phone assistant (not live until set up): prompt, `save_lead` tool schema and setup steps for Vapi, ElevenLabs or Retell. Each call's short lead summary is saved in `phone_leads` (migration 041), with how the caller heard about the business and which line they called, and shown under **Phone leads** in admin.html (`functions/api/phone-leads.js`, `admin-phone-leads.js`); `node test-voice-lead.mjs` checks it.
- `chat-assistant.js` — the "Questions?" chat on every public page: a scripted virtual assistant (no paid service or AI API) that answers quick questions from what the site already says and sends anything detailed to `contact.html`. It never quotes prices (it links to the estimators) and always says it's a virtual assistant. Topics and answers live in its `TOPICS` list; `node test-chat-assistant.mjs` checks that common questions still reach the right answer. Turn it off on a page with `<body data-gpc-chat="off">`
- `functions/api/chat.js`, `admin-chats.js` — every chat is saved (text, time and page path only; no IP, name or cookie) and listed under **Website chats** on `admin.html`. Chats delete themselves 12 months after their last message; the window is `RETENTION` in `functions/api/chat.js` and is also stated in `privacy.html#chat`. Needs `migrations/039_chat_conversations.sql`
- `book.html` — post-quote flow: create account/log in, pick a day/time (>=24h notice), confirm
- `account.html` — login-gated: view bookings, reschedule (only if the current appointment is still >=24h out), subscription terms table
- `admin.html` — password-gated editor for page content and business hours
- `ds-base.js`, `image-slot.js`, `tweaks-panel.jsx`, `_ds/` — shared design-system assets imported from the Claude Design project
- `functions/api/content/[page].js` — GET (public) / PUT (admin-token-protected) page copy
- `functions/api/schedule.js` — GET (public) / PUT (admin-token-protected) weekly business hours
- `functions/api/auth/{signup,login,logout,me}.js` — customer accounts: password hashing (PBKDF2) + session cookie (`session`)
- `functions/api/applicant-auth/{signup,login,logout,me}.js` — applicant accounts, same pattern, separate cookie (`applicant_session`) — required before `/api/applications` accepts a submission
- `functions/api/vendor-auth/{signup,login,logout,me}.js` — vendor accounts, same pattern, separate cookie (`vendor_session`) — required before `/api/vendors` accepts a submission
- `account-gate.js` — shared signup/login widget used by `apply.html` and `vendors-bid.html`; mounted with the right auth prefix for each
- `functions/api/bookings.js`, `functions/api/bookings/[id].js` — create/list/get/reschedule bookings
- `functions/api/bookings/[id]/checkout.js` — creates a Stripe Checkout Session for a booking: `mode: 'subscription'` (with a recurring `price_data`) for `booking_type: 'Monthly'` bookings, `mode: 'payment'` for `One-time` ones
- `functions/api/bookings/[id]/cancel-subscription.js` — self-serve cancellation for no-commitment plans (Biweekly/Monthly, i.e. `months` 0.5 or 1) — cancels the Stripe subscription at period end. 6/12-month plans go through `.../refund.js` instead (see **Payments** below)
- `functions/api/bookings/[id]/verify-payment.js` — confirms payment when the browser returns from Stripe (fast-path; the webhook is the source of truth)
- `functions/api/bookings/[id]/addons.js` — adds a paid add-on to an already-confirmed booking
- `functions/api/stripe/webhook.js` — handles `checkout.session.completed`, `checkout.session.async_payment_succeeded` (marks a booking paid and sends the confirmation email — one-time and the first cycle of a subscription both arrive this way), plus `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted` for ongoing subscription billing. The webhook endpoint must be subscribed to **all six** — see **Payments** below
- `functions/_lib/stripe-customer.js` — creates (once) and persists a real Stripe Customer object per account (`customers.stripe_customer_id`), reused across every subscription that account starts
- `functions/api/pricing/[page].js` — GET (public) / PUT (admin-token-protected) tier pricing
- `functions/api/applications.js`, `functions/api/applications/[id].js` — job applications: POST requires a signed-in applicant account (see `functions/api/applicant-auth/`), GET/PATCH are admin-token-protected
- `functions/api/onboarding/[token].js` — the pre-hire authorization page, reachable only with the token issued alongside a conditional offer
- `functions/api/vendors.js`, `functions/api/vendors/[id].js` — vendor pricing submissions: POST requires a signed-in vendor account (see `functions/api/vendor-auth/`), GET is admin-token-protected
- `functions/api/requests.js`, `functions/api/requests/[id].js` — admin-only view of refund and plan-change requests. The PATCH refuses to mark one settled without the id of the Stripe object that settled it, because this app never moves money itself
- `functions/_lib/auth.js`, `functions/_lib/email.js`, `functions/_lib/stripe.js`, `functions/_lib/stripe-customer.js`, `functions/_lib/payments.js` — shared helpers
- `migrations/*.sql` — schema: `site_content`, `customers`, `sessions`, `bookings`, `schedule_settings`, `pricing_tiers`, `refund_requests`, `contact_messages`, `job_applications`, `prehire_authorizations`, `vendor_submissions`, `plan_change_requests`, `applicant_accounts`, `applicant_sessions`, `vendor_accounts`, `vendor_sessions`. **After pulling new migrations, run them against the live database** — paste each new `.sql` file's contents into the Neon console's SQL Editor (console.neon.tech → your project → SQL Editor) and run it once. As of this repo, the latest is `042_phone_leads_service_type.sql`.

## Ready-to-read copies and page addresses

**Why.** `residential.html`, `commercial.html` and the nine section pages draw
their content in the browser. A reader that runs no scripts (most AI answer
tools, link-preview bots, some crawlers) used to receive only "Loading the
page…". Each of those pages now carries its finished markup inside
`<div id="root">`, between `<!--gpc-prerender:start hash=…-->` and
`<!--gpc-prerender:end-->`. Visitors see that copy first; React then draws the
live page over it exactly as before. Nothing about the build changes: the
copy is committed, and Cloudflare still publishes the folder as it is.

**Keeping it current.** The copy is made from the page's own script, the JSX
modules it loads, `pricing-model.js`, `social-links.js` and `ds-base.js`.
After changing any of them:

```bash
npm install --no-save jsdom@24 react@18.3.1 react-dom@18.3.1 @babel/standalone@7.28.6
node prerender.mjs          # rewrites the copy in each page
node prerender.mjs --check  # renders again, and boots each page over its copy
node test-prerender.mjs     # needs nothing installed
```

Use `--no-save`: those packages are tools for that script and must stay out
of `package.json`, which Cloudflare installs on every deploy.
`test-prerender.mjs` fails while a copy is older than its sources, so a stale
copy cannot be merged unnoticed. The copy uses the built-in default copy and
tier prices; if either is changed from `admin.html`, update the defaults in
the code and run the script again, or readers without scripts keep the old
text. Do not edit the copy by hand.

**Page addresses.** The live site answers at `/residential`, `/contact` and so
on; the `.html` form redirects there. Every link, canonical tag, `og:url`,
business-data URL, `sitemap.xml` and `llms.txt` uses the short form, and the
home page is `/`. New links should do the same (`href="careers"`, not
`href="careers.html"`). `serve.js` maps a path with no extension to its
`.html` file, so local preview matches. Server code under `functions/` still
names some `.html` addresses (Stripe return URLs, emails); those keep working
through the redirect.

## Local preview

```bash
npm install
node serve.js
```

Opens a plain static file server on `http://localhost:8080`. The
`/api/content/*` routes only exist once deployed to Cloudflare Pages, so
locally the pages fall back to their built-in default copy — this is expected.

## Deploying (Cloudflare Pages, connected to GitHub)

1. Push this repo to GitHub.
2. In the Cloudflare dashboard: **Workers & Pages → Create → Pages → Connect to Git**, pick this repo.
3. Build settings: Framework preset **None**, build command **(empty)**, build output directory **/**.
   Cloudflare runs `npm install` automatically because `package.json` is present, which is what
   makes `@neondatabase/serverless` available to the function bundler. The `functions/` directory
   is auto-detected — no extra config needed.
4. In **Settings → Environment variables**, add for the Production (and Preview) environment:
   - `DATABASE_URL` — the Neon connection string (`postgresql://...neon.tech/neondb?sslmode=require&channel_binding=require`)
   - `ADMIN_TOKEN` — a long random secret; whoever has it can edit content, hours and pricing at `/admin.html`
   - `STRIPE_SECRET_KEY` — **required for bookings to complete.** See **Payments** below.
   - `STRIPE_WEBHOOK_SECRET` — **required.** See **Payments** below.
   - `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` *(optional but recommended)* — send/receive email as `gulfproclean@gmail.com`. Without these, bookings and contact form submissions still work, they just don't send any email. See **Email** below for the one-time Google Cloud setup.
   - `RESEND_API_KEY` *(add as an encrypted Secret)* and optionally `RESEND_SENDER_EMAIL` / `RESEND_SENDER_NAME` — send the thank-you auto-reply to people who use the Contact Us form through Resend. The sender defaults to `BREVO_SENDER_EMAIL`, and its domain must be verified in Resend. The old `FROM_EMAIL` variable is no longer read.
   - `BREVO_API_KEY` *(add as an encrypted Secret)*, `BREVO_SENDER_EMAIL`, and optionally `BREVO_SENDER_NAME` — the backup for that auto-reply, used when Resend isn't set up or rejects the email. `BREVO_SENDER_EMAIL` must be a sender verified in Brevo. Without either provider, the form still works; the visitor just gets no auto-reply. See **Contact form auto-reply (Resend, Brevo backup)** below.
5. Deploy. The site is live at the `*.pages.dev` URL Cloudflare assigns (a custom domain can be attached afterward in the same project's **Custom domains** tab).

## Editing content

Visit `/admin.html` on the deployed site, paste in the admin token, edit the
JSON for either page, and save. Changes appear on next page load — no
redeploy needed. The same page's **Business hours** section controls which
days/times customers can pick when booking.

## Payments (Stripe)

Booking now requires real payment. When a customer confirms a booking, the
site creates the booking row as `unpaid`, opens a **Stripe Checkout
Session**, and redirects them to Stripe's hosted payment page. No card
details ever touch this app's servers — Stripe hosts the entire payment
form.

**One-time bookings** (`booking_type: 'One-time'`) use `mode: 'payment'` for
the full amount, same as always.

**Recurring bookings** (`booking_type: 'Monthly'` — Biweekly/Monthly/6-Month/
12-Month plans) use `mode: 'subscription'` — this is real recurring billing,
not a single lump-sum charge for the whole term. `functions/api/bookings/[id]/
checkout.js` builds a `price_data.recurring` line item from the booking's
already-computed `per_visit_price`:

- **Biweekly (0.5mo)** bills every 2 weeks; **Monthly, 6-Month, and 12-Month**
  all bill monthly. (The 6- and 12-month plans are a *commitment*, not a
  billing cadence — the customer is still charged every month, just for a
  guaranteed 6 or 12 cycles. Stripe has no native "committed term" concept, so
  it's enforced via `subscription_data.cancel_at` set to the term's end date —
  Stripe stops billing and cancels automatically there rather than renewing
  forever.)
- Each cycle's charge is `per_visit_price × visits in that cycle` (visits/week
  × 4, or × 2 for the biweekly cycle) — derived from the booking's own stored
  `visits_count`/`months`, never recomputed from scratch.
- The first Stripe Customer object for an account is created lazily on first
  subscription checkout and persisted as `customers.stripe_customer_id`
  (`functions/_lib/stripe-customer.js`), then reused for every later booking
  by that account.

On success they're redirected back and the booking is marked `paid` (see
`functions/api/bookings/[id]/verify-payment.js`); a Stripe **webhook** is the
actual source of truth for this (`functions/api/stripe/webhook.js`), so
payment still gets recorded correctly even if the customer closes the tab
right after paying.

### Cancellation

- **No-commitment plans (Biweekly/Monthly)**: self-serve, from **My
  Account** → **Cancel subscription**
  (`functions/api/bookings/[id]/cancel-subscription.js`). Cancels at the end
  of the current billing period — no further charges, and the customer keeps
  whatever's already been paid for in the period they're in.
- **Committed plans (6/12-Month)**: no self-serve cancel button — these carry
  a real discount tied to the commitment, so early cancellation goes through
  the existing **Request a refund** review flow
  (`functions/api/bookings/[id]/refund.js`), same as before. That endpoint now
  also cancels the underlying Stripe subscription immediately when it
  processes a cancellation, so a refunded booking can't keep billing.
- Either path, `functions/api/stripe/webhook.js`'s
  `customer.subscription.deleted` handler is what finalizes `canceled_at` and
  `subscription_status = 'canceled'` once Stripe confirms the subscription is
  actually gone.

Setup:

1. Create a [Stripe](https://stripe.com) account (test mode is fine to start).
2. **Developers → API keys** → copy the **Secret key** (`sk_test_...` while testing,
   `sk_live_...` once you're ready for real charges) → set it as `STRIPE_SECRET_KEY`.
3. **Developers → Webhooks → Add endpoint** → URL: `https://<your-site>/api/stripe/webhook`
   → select **all six** of these events:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `invoice.paid`
   - `invoice.payment_failed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`

   Then save and copy the **Signing secret** (`whsec_...`) → set it as `STRIPE_WEBHOOK_SECRET`.

   The first two matter for both one-time and the *first* cycle of a
   subscription. Card payments settle instantly and arrive as
   `checkout.session.completed` with `payment_status: paid`. Delayed methods
   (ACH, Cash App Pay, bank debits) send `checkout.session.completed` first with
   the payment *not* yet paid — the handler correctly ignores that — and then
   `checkout.session.async_payment_succeeded` when the funds actually clear.
   The other four track a subscription after that first cycle: renewal
   payments, failed cards, Stripe-side status changes, and cancellation.
   Missing any of the six leaves some part of the subscription lifecycle
   silently unreflected in the database while Stripe's side of it keeps
   going.
4. Redeploy (env var changes need a new deployment to take effect, or restart the Function).

**Without both of these set, "Confirm booking" will fail** with a clear
"Payments are not configured yet" error — there's no fallback that lets a
booking through unpaid.

If a customer starts checkout but doesn't finish it, the booking stays
`unpaid` — it shows up in **My Account** tagged "Unpaid" with a **Pay now**
button that reopens Checkout for the same amount, rather than disappearing
or silently double-booking the slot.

**Pricing integrity:** the amount charged is computed entirely server-side
(`functions/_lib/pricing.js`) from raw selections — property size, tier,
frequency, add-on picks — not from a total the browser sends. The client
never gets to state "the total is $X"; it can only state "I picked this
tier, this frequency, these add-ons," and the server derives the price
from those using the same formulas as the on-page calculator, pulling
current tier pricing from `pricing_tiers` at request time. Tampering with
the page's JavaScript can no longer produce a cheaper Stripe charge.
One inherent limit remains: property size (sq ft) and commercial scope
details (restroom count, etc.) are still self-reported by the customer —
no web form can verify the true size of a building. What's closed off is
independent manipulation of price, discounts, add-on cost, visit count,
or tax once a stated size is given.

### Going live

Switching from test to live is only the two environment variables — there is
nothing else to migrate. Amounts are built from the booking's own stored
total/per-visit price through Stripe's `price_data` at request time (one-time
and recurring alike), so there are no Product or Price objects in the Stripe
account to recreate.

1. Flip the Stripe dashboard to **live mode** (toggle, top right) and redo the
   webhook endpoint step above against your real domain. A test-mode endpoint
   does not receive live events, and its signing secret will not verify them.
2. Copy the live secret key (`sk_live_...`) and the live endpoint's signing
   secret (`whsec_...`).
3. In Cloudflare Pages → Settings → Environment variables, set both **on the
   Production environment only.** Leave Preview on the test key — otherwise
   every preview branch deployment takes real money off real cards.
4. Redeploy, then put one real card through a small booking and refund yourself
   from the Stripe dashboard to confirm the whole loop.

## Refunds and plan changes — done by hand

**No code path in this application moves money out of Stripe.** This is
deliberate. `functions/api/bookings/[id]/refund.js` and
`.../plan-change.js` compute an amount, write a row to `refund_requests` or
`plan_change_requests`, and stop. Auto-issuing refunds against a freshly
written proration calculation, with no human in the loop, was not a risk worth
taking. (`refund.js` is the one exception to "no code path moves money": it
does immediately cancel the booking's underlying Stripe *subscription* — not
issue a refund — so a canceled booking with a real Stripe subscription
attached can't keep billing while the actual refund waits on human review.
See **Payments → Cancellation** above.)

The consequence is that **somebody has to actually do it in Stripe**, or the
customer is never paid. Pending requests appear in the **Money requests**
section at the top of `/admin.html`.

### Issuing a refund

1. `/admin.html` → **Money requests** → find the pending request. It shows the
   amount owed, visits delivered vs. remaining, and a link straight to the
   original payment in Stripe.
2. Click that link (or Stripe dashboard → **Payments** → find the payment
   intent).
3. **Refund** (top right) → enter the amount from the admin screen — it is
   usually a *partial* refund, because delivered visits are deducted — → pick a
   reason → **Refund**.
4. Copy the refund id (`re_...`) from the resulting refund.
5. Back in **Money requests**, paste the `re_...` id and your name, then
   **Record as processed**. The screen refuses to mark it settled without that
   id, on purpose: it is the only thing tying the record to real money.
6. Email the customer. Nothing here notifies them automatically. Stripe returns
   card refunds in 5–10 business days.

### Applying a plan change

Same shape, except the difference can go either direction. The admin screen
shows it as **charge** or **credit**:

- **Credit** (customer moved to a cheaper plan): refund the difference against
  the original payment, exactly as above.
- **Charge** (customer moved to a more expensive plan): Stripe dashboard →
  **Payments → Create payment**, or send an invoice from **Invoices → Create
  invoice** to their email. Do not ask for card details over the phone.

Then record the resulting `pi_...` or `re_...` id in **Money requests** and
adjust `months` / `visits_count` on the booking to match what they now have.

### What is not automated

Neither request type emails the customer, and declining a request does not
notify them either. Contact them yourself. If that becomes a burden, the place
to add it is `functions/_lib/email.js`, alongside the booking templates.


## Email (Gmail — contact form, booking confirmations)

`gulfproclean@gmail.com` is the email address for **everything**: every
outbound message is sent *from* it, and every business notification
(contact form submissions, new paid bookings) is sent *to* it. Sending goes
through the **Gmail API** (`functions/_lib/email.js`), authenticated with an
OAuth2 refresh token — not Gmail's SMTP servers, since Cloudflare Pages
Functions can only make HTTPS calls, not raw SMTP connections. The API call
itself needs no per-message setup; only the one-time OAuth authorization
below.

### One-time setup (manual, in Google Cloud Console)

You only need to do this once. It creates three long-lived values
(`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`) that let
the site send mail as `gulfproclean@gmail.com` indefinitely, without
storing the account's actual password anywhere.

1. **Create a Google Cloud project.**
   Go to [console.cloud.google.com](https://console.cloud.google.com),
   signed in as `gulfproclean@gmail.com`. Click the project dropdown (top
   left) → **New Project**. Name it e.g. "Gulf ProClean" → **Create**.

2. **Enable the Gmail API.**
   With that project selected, go to **APIs & Services → Library**, search
   "Gmail API", open it, click **Enable**.

3. **Configure the OAuth consent screen.**
   Go to **APIs & Services → OAuth consent screen**.
   - User type: **External** → Create.
   - Fill in the required fields: App name ("Gulf ProClean"), User support
     email (`gulfproclean@gmail.com`), Developer contact email
     (`gulfproclean@gmail.com`). Save and continue.
   - **Scopes**: click **Add or remove scopes**, manually add
     `https://www.googleapis.com/auth/gmail.send`, then Update → Save and continue.
   - **Test users**: add `gulfproclean@gmail.com` → Save and continue.
   - On the summary screen, go back to the consent screen's overview page
     and click **Publish App** → **Confirm**. This moves it out of
     "Testing" status. (You'll still see an "unverified app" warning when
     authorizing in step 5 below — that's expected and safe to click
     through, since it's your own app requesting access to your own
     account. Publishing without full Google verification just avoids
     Testing mode's refresh tokens expiring every 7 days.)

4. **Create OAuth credentials.**
   Go to **APIs & Services → Credentials → Create Credentials → OAuth
   client ID**.
   - Application type: **Web application**.
   - Name: anything, e.g. "Gulf ProClean site".
   - Under **Authorized redirect URIs**, add:
     `https://developers.google.com/oauthplayground`
   - Create. A dialog shows a **Client ID** and **Client Secret** — copy both.

5. **Get a refresh token via Google's OAuth Playground.**
   Go to [developers.google.com/oauthplayground](https://developers.google.com/oauthplayground).
   - Click the gear icon (top right) → check **Use your own OAuth
     credentials** → paste in the Client ID and Client Secret from step 4 → Close.
   - In the left panel's scope box, paste
     `https://www.googleapis.com/auth/gmail.send` → click **Authorize APIs**.
   - Sign in as `gulfproclean@gmail.com`. You'll hit the "Google hasn't
     verified this app" screen — click **Advanced** → **Go to Gulf
     ProClean (unsafe)** → **Allow**.
   - Back in the Playground, click **Exchange authorization code for
     tokens**. A **Refresh token** appears in the response — copy it.

6. **Add the three values to Cloudflare Pages.**
   Pages project → **Settings → Environment variables** (Production and
   Preview) → add:
   - `GMAIL_CLIENT_ID` — from step 4
   - `GMAIL_CLIENT_SECRET` — from step 4
   - `GMAIL_REFRESH_TOKEN` — from step 5

7. **Redeploy** (or trigger a new deployment from the Pages dashboard) so
   the functions pick up the new environment variables.

Nothing else needs to change — `functions/_lib/email.js` is a no-op on every
send function until all three `GMAIL_*` variables are set, so the site still
works end-to-end (contact form submits, bookings complete) even before email
is configured; it just won't deliver anything yet.

Gmail's normal sending limits apply (500 messages/day for a regular Gmail
account) — plenty for a small business site's contact form + booking
volume.

### What fires automatically, and where it goes

- **Contact Us form** (`functions/api/contact.js`) — every submission is
  stored in `contact_messages` regardless of email, then
  `sendContactNotificationEmail` sends a notification **to**
  `gulfproclean@gmail.com` **from** `gulfproclean@gmail.com`, with the
  submitter's name, email, phone, page, and message. `Reply-To` is set to
  the submitter's email, so replying in Gmail goes straight back to them.
- **Contact Us auto-reply** (`functions/api/contact.js` →
  `sendContactAutoReplyEmail`) — a short thank-you **to the submitter**,
  sent through **Resend** (Brevo as backup), not Gmail. See **Contact form
  auto-reply (Resend, Brevo backup)** below.
- **Booking paid** (`functions/_lib/payments.js` → `markBookingPaid`, called
  from both the Stripe webhook and the client-side payment-verification
  fallback, whichever arrives first) — fires two emails, both sent from
  `gulfproclean@gmail.com`:
  - `sendBookingConfirmationEmail` → the **customer's** email: service,
    address, billing plan, scheduled date/time, total paid.
  - `sendBookingNotificationEmail` → `gulfproclean@gmail.com`: everything
    submitted for the booking — customer name, email, phone, service
    address, billing address (if different), tier, billing plan, frequency,
    visit count, scheduled date/time, notes, and total paid.
  Both are idempotent with the booking itself — they only send the first
  time a given booking flips to `paid`, so a webhook/fallback race can't
  double-send.
- **Reschedule** — the existing reschedule flow re-sends the customer
  confirmation with the updated date/time (unchanged by this section).

## Contact form auto-reply (Resend, Brevo backup)

Every Contact Us submission also sends the visitor a short thank-you. It says
the message was received and will be answered by the next business day,
asks them to add info@gulfproclean.com to their contacts (and to check spam
or promotions) so our replies reach them, gives the website, and never
repeats what they typed, because the form has no login and anyone can enter
any address. At most one thank-you goes to a given address in 24 hours, on
top of the form's per-IP rate limit.

It goes out through Resend (`functions/_lib/resend.js`) first. Brevo
(`functions/_lib/brevo.js`) is tried only when Resend isn't configured or
clearly rejected the email (an HTTP 4xx, such as an unverified domain or a bad
key). After a timeout, network error or 5xx from Resend, Brevo is not tried,
because Resend may have sent it and a second copy would be a duplicate.

Every attempt is logged in the `sent_emails` table
(`migrations/038_sent_emails.sql`) with the service used (`resend`, `brevo`,
or `none` when nothing was sent) and the outcome. Before each send the site
counts that table to keep both accounts on their **free plans**
(`functions/_lib/email-log.js`):

| Service | Free limit | Site stops at |
|---|---|---|
| Resend | 100 a day, 3,000 a month | 95 in the last 24 hours, 2,950 in the last 31 days |
| Brevo | 300 a day | 290 in the last 24 hours |

When Resend reaches its cap the email goes through Brevo. When both are at
their caps the email is not sent (`status = skipped`), rather than paying for
it.

The business inbox (gulfproclean@gmail.com) gets an email, through Gmail so
it doesn't use either allowance, at most once a day for each of these:

- **Heads up** (`purpose = free_limit_warning`): about 80% is used, meaning
  Resend has used 80% of its monthly cap, or Resend and Brevo together have
  used 80% of their combined daily caps. Nothing has stopped yet.
- **Action needed** (`purpose = free_limit_alert`): both are out, and emails
  to visitors have stopped until a plan is upgraded or the window rolls over.

After upgrading a plan, raise the matching cap in Cloudflare Pages →
Settings → Variables and Secrets (plain Text, a whole number):
`RESEND_DAILY_CAP`, `RESEND_MONTHLY_CAP` or `BREVO_DAILY_CAP`. Without them
the site keeps stopping at the free limits. The margins leave room for emails sent outside the site, such as a test
from the Resend dashboard or a Brevo campaign, which share the same allowance
but are not in the table. Don't turn on Resend's pay-as-you-go.

To see what went out:

```sql
select created_at, provider, status, purpose, to_email, error, note
from sent_emails order by created_at desc limit 50;
```

Resend setup:

1. In Resend → **Domains**, add `gulfproclean.com` and add the DNS records it
   shows in Cloudflare DNS, then wait for it to show **Verified**. Until then
   Resend rejects every send with HTTP 403 and Brevo takes over.
2. In Resend → **API Keys**, create a key with **Sending access**.
3. In Cloudflare Pages → **Settings → Variables and Secrets**, add
   `RESEND_API_KEY` as an encrypted Secret. `RESEND_SENDER_EMAIL` is optional
   and defaults to `BREVO_SENDER_EMAIL`. Do not reuse the old `FROM_EMAIL`;
   it is ignored.

Brevo setup (backup):

1. In Brevo, verify the sender address (**Senders, Domains & Dedicated IPs →
   Senders**). Authenticating the domain there (SPF/DKIM) is strongly
   recommended for inbox placement.
2. In Brevo, create an API key (**SMTP & API → API keys**). If Brevo's
   authorized-IPs restriction is on, Cloudflare's changing IPs will be
   blocked, so leave it off for API keys.
3. In Cloudflare, add `BREVO_API_KEY` (as an encrypted Secret),
   `BREVO_SENDER_EMAIL` (the verified sender) and optionally
   `BREVO_SENDER_NAME`.

Run `migrations/037_contact_auto_reply_status.sql` once in the Neon SQL
Editor. After that, each `contact_messages` row records what happened in
`auto_reply_status` (`sent`, `failed`, `not_configured`, `skipped`). The
provider's id is in `auto_reply_message_id`, prefixed `resend:` or `brevo:`,
and any error, including a Resend rejection that Brevo then covered, is in
`auto_reply_error`. The submission itself never fails because of email.

## Renewal reminders (6- and 12-month subscriptions)

`functions/api/cron/renewal-reminders.js` emails a renewal reminder at
roughly 30 days, 15 days, and on the day a 6- or 12-month subscription's
commitment period ends. It requires the `GMAIL_*` variables (see above) plus a
`CRON_SECRET` environment variable, and expects to be called as:

```
POST /api/cron/renewal-reminders
x-cron-secret: <CRON_SECRET>
```

**This route is not called automatically yet** — Cloudflare Pages Functions
have no built-in cron trigger. Wire up a daily call yourself, e.g. a GitHub
Actions scheduled workflow:

```yaml
# .github/workflows/renewal-reminders.yml
on:
  schedule:
    - cron: '0 14 * * *'  # once daily
jobs:
  remind:
    runs-on: ubuntu-latest
    steps:
      - run: |
          curl -fsS -X POST https://<your-site>.pages.dev/api/cron/renewal-reminders \
            -H "x-cron-secret: ${{ secrets.CRON_SECRET }}"
```

or a small standalone Cloudflare Worker with its own `[triggers] crons`
entry that does the same `curl`. Either way, set the same `CRON_SECRET`
value on both sides. Until this is wired up, the route can still be called
manually (e.g. from a browser or curl with the header) to send reminders.

## Scheduling and add-ons

- Visit times are offered in 4-hour windows (e.g. 8am/12pm/4pm), based on that day's business hours.
- A booking captures one confirmed visit slot. If the plan recurs (e.g. weekly), the schedule step
  shows an estimated preview of the next few visit dates based on the selected frequency — those
  aren't individually booked yet, just previewed; only the first visit is stored.
- Each add-on selected in the calculator gets its own frequency: "every visit" (charged once per
  visit for the life of the plan) or "one-time" (charged once total). This is priced into the
  quote and carried through to the final charge.
- At scheduling, the customer picks which purchased add-ons apply to that specific visit. The
  API rejects any add-on that wasn't actually part of the purchased quote.

## Page structure — why every section has its own page

`residential.html` and `commercial.html` used to be one long scroll each, with
service tiers, plans, add-ons and the quote calculator stacked under the hero
and reached by `#anchor`. Each section is now a page of its own, so it can be
linked to, titled, described for search, and read without scrolling past
everything else.

The mechanics are worth knowing before editing:

- A page loads `gulfproclean-shared.jsx`, then its side's `*-sections.jsx`,
  then its own inline `app-script`, and **evaluates all three as one script**.
  That is deliberate: `const` declarations inside an indirect `eval` stay in
  that eval's own lexical scope, so three separate evals would not see each
  other's constants. Splitting them again will break every shared constant.
- `SECTION_PAGES` in `gulfproclean-shared.jsx` drives the nav, the section
  index cards, and the prev/next pager. Adding a section means adding one entry
  there and one HTML file — nothing else.
- Choosing a plan used to set React state the calculator read directly. Across
  pages the selection travels in the query string instead
  (`residential-quote.html?tier=Preferred&frequency=2+visits+weekly`), read by
  `usePlanPreset()`.
- The section markup was moved verbatim, so tier copy and pricing are byte-for-byte
  what they were. Each section's own heading was promoted from `<h2>` to `<h1>`
  so every page has exactly one.
- Old anchor links (`residential.html#calculator` and friends) still work: the
  overview pages forward them to the section page that now owns that content,
  so bookmarks, sent emails and search results do not break. `LEGACY_ANCHORS`
  in `gulfproclean-shared.jsx` is the map.
- `residential.html` and `commercial.html` keep the `EDITMODE` tweaks block and
  the Claude Design tweaks panel. The section pages use the fixed palette
  constants in `gulfproclean-shared.jsx` instead.

## Hiring

Open roles live in `careers-data.js`. Closing a role is one line — set
`open: false`. Pay ranges there are drafts: **confirm them before a posting goes
live**, and note that Florida's minimum wage rises to $15.00/hour on
September 30, 2026, which every current range already clears.

The flow is: apply → phone screen → interview → paid working interview →
**written conditional offer** → background check and work authorization →
first day. The order matters, and the code enforces it.

**Nothing sensitive is collected before a conditional offer.** `apply.html` asks
for no Social Security number, no date of birth, no driver licence number and no
documents. After an offer, admin issues a one-time token that unlocks
`onboarding.html`, where the candidate signs:

- The **FCRA disclosure and authorization** for a background check. The
  disclosure is rendered in its own bordered block containing the disclosure and
  nothing else, with the authorization separate from it — that standalone
  requirement (15 U.S.C. § 1681b(b)(2)) is what most employers get wrong.
- A **separate** motor-vehicle-record authorization, shown only for roles whose
  `drives` flag is true.
- Acknowledgment of the Form I-9 process.

Identifiers (SSN, date of birth) go to the consumer reporting agency through
its own portal — this app never stores them. I-9 documents are examined in
person on day one. What `prehire_authorizations` stores is the evidence of
consent: who signed what, when, and from which IP.

Two Florida-specific things the code does on purpose:

- `apply.html` asks the conviction question, collects references and employment
  history, captures driving-record consent, and the process includes an
  interview — the elements s.768.096, Fla. Stat. sets out for the presumption
  against negligent-hiring liability. A "yes" is presented for individual
  assessment, never as an automatic disqualification, and the page tells
  applicants not to disclose arrests without conviction, sealed or expunged
  records, or juvenile matters.
- `careers-process.html` describes E-Verify as running **post-hire within three
  business days** per s.448.095, Fla. Stat., applied to every hire so nothing
  has to change when headcount passes 25. It is never used to pre-screen.

`careers-process.html` is the public version of all of this. Keep it accurate —
it is what an applicant will hold you to.

**This is a working process, not legal advice.** Have an employment attorney
review `careers-process.html`, `apply.html` and `onboarding.html` before the
first hire, and get the actual FCRA Summary of Rights PDF in place — the
pages reference it as an attachment to the offer email.

## Vendors

`vendors.html` publishes the 18 trade categories we subcontract and the Florida
licence each requires; `vendors-data.js` is the single source for both that page
and the submission form. `vendors-bid.html` captures licence, insurance,
service area, response times and a rate card.

Two rules are enforced in the API, not just the browser, because both are real
liability:

- A vendor with neither workers' compensation coverage nor a valid Florida
  exemption certificate is refused. If a subcontractor has no coverage, its
  workers become the hiring contractor's employees for injury purposes.
- A vendor selecting a licensed trade without a licence number is refused,
  because an unverifiable licence cannot be verified.

`PATCH /api/vendors/:id` will not set a vendor to `approved` until its licence
is marked verified (where the trade needs one), its certificate of insurance is
recorded, and workers' comp is confirmed. Verify licences **directly with the
issuing authority** — myfloridalicense.com for DBPR, fdacs.gov for pest
control — not from a photo of a card. `migrations/022` includes an index on
`license_expires` for approved vendors; querying it weekly is how you catch a
lapse before it becomes a claim.

## Reviewing applicants and vendors

Both live in `/admin.html` (`admin-hiring.js`) behind the same admin token as
the content and pricing editors, alongside **Money requests** (`admin-requests.js`),
which is where refund and plan-change requests surface. Applicants can be moved through the status
pipeline, annotated, and issued the pre-hire link; vendors can be marked
verified, checked off for COI/W-9/workers' comp, and approved.
