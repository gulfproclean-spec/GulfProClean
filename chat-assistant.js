// chat-assistant.js
// ---------------------------------------------------------------------------
// The "Questions?" chat on every public page. A scripted virtual assistant:
// it matches what a visitor types against a fixed set of topics and answers
// only from what the site itself already says (tiers, plans, add-ons, service
// area, booking rules and the Service Agreement on book.html). Anything it
// can't answer, or anything that needs a person (custom quotes, complaints,
// special requests), gets a short reply and a link to the contact page.
//
// Rules for this file:
// - No paid service, AI API or third-party script. Each exchange is saved
//   to this site's own database through /api/chat (functions/api/chat.js),
//   kept 12 months and readable only on admin.html. The chat says so and
//   links to privacy.html#chat. The only other call is a read of the public
//   booking hours (/api/schedule) when someone asks about hours.
// - It says it's a virtual assistant. It must never claim to be a person.
// - No prices in answers. Prices live in the estimators (pricing-model.js),
//   so the chat links there instead of repeating numbers that could drift.
//   If a policy below changes on the site (discount ladder, cancellation
//   terms, booking notice), change the answer here in the same pass.
// - Visitor text is only ever set with textContent. Links come only from the
//   PAGES list below, never from what was typed.
//
// Turn it off on a page with <body data-gpc-chat="off">.
// ---------------------------------------------------------------------------

(function () {
  'use strict';

  var NAVY = '#153238', GOLD = '#b68235', GOLD_DARK = '#8a6221', CREAM = '#f5f2ec', RULE = '#d8d3c8';
  // Discount wording, kept in step with pricing-model.js (NEW_CUSTOMER_OFFER):
  // new customers, homes and businesses, get 50% off the first visit on a
  // no-contract Biweekly or Monthly plan. Not on one-time cleans or 6- and
  // 12-month plans. After the first visit, the plan price.
  // Limited time: bookings made through Dec 7 2026, 11:59 PM Central
  // (pricing-model.js NEW_CUSTOMER_OFFER.endsAt). After that the assistant
  // stops mentioning it.
  var OFFER_RUNNING = Date.now() < Date.parse('2026-12-08T06:00:00Z');
  // Days before December 8 are fully booked (functions/_lib/scheduling.js
  // FIRST_BOOKABLE_DATE). Until then, asks for a sooner visit get that answer.
  var FULLY_BOOKED_NOW = Date.now() < Date.parse('2026-12-08T06:00:00Z');
  var NEW_CUSTOMER_OFFER = 'new customers get 50% off their first visit when they sign up for a biweekly or monthly plan by December 7. It isn\u2019t available on one-time cleans or 6- and 12-month plans.';
  var COMMERCIAL_FIRST_MONTH = NEW_CUSTOMER_OFFER;
  var HOME_FIRST_TIME = NEW_CUSTOMER_OFFER;

  // Every link the assistant can show. Answers refer to these by key.
  var PAGES = {
    contact:     { href: '/contact.html', text: 'Send us a message' },
    areas:       { href: '/service-areas.html', text: 'See every area we serve' },
    resQuote:    { href: '/residential-quote.html', text: 'Get my home price' },
    comQuote:    { href: '/commercial-quote.html', text: 'Get my business price' },
    resPlans:    { href: '/residential-plans.html', text: 'Home plans' },
    comPlans:    { href: '/commercial-plans.html', text: 'Business plans' },
    resTiers:    { href: '/residential-tiers.html', text: 'Compare home tiers' },
    comTiers:    { href: '/commercial-tiers.html', text: 'Compare business tiers' },
    resAddons:   { href: '/residential-addons.html', text: 'Home add-ons' },
    comAddons:   { href: '/commercial-addons.html', text: 'Business add-ons' },
    residential: { href: '/residential.html', text: 'Home cleaning' },
    commercial:  { href: '/commercial.html', text: 'Commercial cleaning' },
    account:     { href: '/account.html', text: 'My Account' },
    careers:     { href: '/careers.html', text: 'Open jobs' },
    vendors:     { href: '/vendors.html', text: 'Vendors & subcontractors' }
  };
  function L(key, text) { return { link: key, text: text }; }

  // Longest names first so 'panama city beach' wins over 'panama city'.
  var SERVED = ['blue mountain beach', 'fort walton beach', 'panama city beach', 'santa rosa beach', 'dune allen beach', 'watersound beach', 'pensacola beach', 'okaloosa island', 'seagrove beach', 'rosemary beach', 'miramar beach', 'navarre beach', 'emerald coast', 'grayton beach', 'blue mountain', 'south walton', 'perdido key', 'mary esther', 'water color', 'water sound', 'inlet beach', 'fort walton', 'gulf breeze', 'panama city', 'watersound', 'valparaiso', 'dune allen', 'alys beach', 'watercolor', 'pensacola', 'niceville', 'shalimar', 'seagrove', 'thirty a', 'perdido', 'miramar', 'navarre', 'grayton', 'seaside', 'destin', 'fwb', '30a', 'pcb'];
  var SERVED_LABEL = 'Pensacola area (Pensacola, Pensacola Beach, Perdido Key, Gulf Breeze, Navarre, Navarre Beach); Fort Walton Beach and Destin (Mary Esther, Fort Walton Beach, Okaloosa Island, Shalimar, Niceville, Valparaiso, Destin); Miramar Beach and 30A (Miramar Beach, Santa Rosa Beach, Dune Allen Beach, Blue Mountain Beach, Grayton Beach, WaterColor, Seaside, Seagrove Beach, WaterSound, Alys Beach, Rosemary Beach, Inlet Beach); Panama City Beach (Panama City Beach, Panama City)';
  // Nearby places the site doesn't list. The assistant never says yes or no
  // for these; it asks the visitor to check with the team.
  var NEARBY = ['crestview', 'milton', 'pace', 'freeport', 'defuniak', 'lynn haven', 'mexico beach', 'eglin', 'hurlburt', 'cantonment', 'gulf shores', 'orange beach', 'mobile', 'tallahassee', 'callaway', 'baker', 'holt', 'bluewater bay'];

  // -- Text matching ---------------------------------------------------------

  function normalize(s) {
    return String(s || '').toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[^a-z0-9'\s]/g, ' ')
      .replace(/'s\b/g, '')
      .replace(/'/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function stem(w) {
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function editDistanceAtMostOne(a, b) {
    if (a === b) return true;
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    var i = 0, j = 0, edits = 0;
    while (i < la && j < lb) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (la > lb) i++; else if (lb > la) j++; else { i++; j++; }
    }
    return edits + (la - i) + (lb - j) <= 1;
  }
  function hasWord(tokens, word) {
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (t === word) return true;
      if (word.length >= 5 && t.length >= 5 && editDistanceAtMostOne(t, word)) return true;
    }
    return false;
  }
  function hasPhrase(padded, phrase) { return padded.indexOf(' ' + phrase + ' ') !== -1; }

  // -- Topics ------------------------------------------------------------------
  // words: single words (matched after stemming, with small typo tolerance).
  // phrases: multi-word matches on the normalized text.
  // A higher priority wins a tie, so specific topics beat general ones.

  function sideOf(ctx) { return ctx.side; }

  var TOPICS = [
    {
      id: 'greeting', priority: 1,
      words: { hi: 3, hello: 3, hey: 3, hiya: 3, howdy: 3, yo: 2, morning: 1, afternoon: 1, evening: 1 },
      phrases: { 'good morning': 3, 'good afternoon': 3, 'good evening': 3 },
      answer: function () {
        return [[pick(['Hi there! \ud83d\udc4b', 'Hey! \ud83d\udc4b', 'Hello! \ud83d\udc4b']) +
          ' What can I help you with? I can answer quick questions about our services, pricing, service area and booking.']];
      },
      chips: ['Get a price', 'Service area', 'Book a cleaning']
    },
    {
      id: 'thanks', priority: 1,
      words: { thanks: 3, thank: 3, thx: 3, ty: 2, appreciate: 3, awesome: 1, great: 1, perfect: 1, bye: 3, goodbye: 3 },
      phrases: { 'thank you': 3, 'that helps': 3, 'thats all': 3, 'see you': 2 },
      answer: function () {
        return [[pick(["You're welcome! Have a great day.", 'Happy to help! Have a great day.', 'Anytime! Have a great day.']) +
          ' If anything else comes up, I\u2019m right here.']];
      }
    },
    {
      id: 'bot', priority: 6,
      words: { bot: 3, robot: 3, human: 3, ai: 3, chatbot: 3, automated: 3, real: 1, person: 2, someone: 2,
        representative: 3, rep: 2, agent: 2, operator: 3, owner: 2, manager: 2 },
      phrases: { 'real person': 4, 'talk to someone': 4, 'speak to someone': 4, 'speak with someone': 4, 'talk to a person': 4,
        'live person': 4, 'are you real': 4, 'are you a bot': 4, 'are you human': 4, 'customer service': 3 },
      answer: function () {
        return [
          ["I'm Gulf ProClean's virtual assistant, not a person, so I can only answer quick questions."],
          ['To reach our team, ', L('contact', 'send us a message'), '.']
        ];
      }
    },
    {
      id: 'services', priority: 2,
      words: { service: 2, offer: 2, provide: 2, do: 0, types: 1, kind: 1 },
      phrases: { 'what do you do': 4, 'what do you offer': 4, 'what services': 4, 'what do you clean': 4, 'services do you': 4,
        'do you clean': 2, 'what kind of cleaning': 4, 'types of cleaning': 4 },
      answer: function () {
        return [
          ['We clean homes and businesses from Pensacola to Panama City Beach:'],
          ['\u2022 Homes and condos: standard and deep cleans', '\n\u2022 Vacation rental turnovers', '\n\u2022 Move-in and move-out cleans',
           '\n\u2022 Offices, retail, restaurants and property portfolios', '\n\u2022 Add-ons like windows, ovens, carpets and more'],
          ['Is this for a home or a business?']
        ];
      },
      chips: ['For my home', 'For my business']
    },
    {
      id: 'residential', priority: 3,
      words: { house: 3, home: 3, condo: 3, apartment: 3, townhouse: 3, townhome: 3, residential: 3, residence: 3 },
      phrases: { 'for my home': 4, 'my house': 3, 'my home': 3, 'for my house': 4 },
      setSide: 'residential',
      answer: function () {
        return [
          ['For homes and condos we do standard and deep cleans, vacation rental turnovers and move-in/move-out cleans, with the same crew returning so nothing gets relearned each visit.'],
          ['Pricing is based on your rooms and home size. You can see your exact price in under a minute, no account needed: ', L('resQuote'), '.']
        ];
      },
      chips: ['Plans & discounts', "What's included", 'Book a cleaning']
    },
    {
      id: 'commercial', priority: 3,
      words: { office: 3, business: 3, commercial: 3, restaurant: 3, retail: 3, store: 2, shop: 2, warehouse: 2,
        hoa: 3, building: 2, portfolio: 3, facility: 3, clinic: 2, medical: 2, church: 2, gym: 2, suite: 1, company: 2 },
      phrases: { 'for my business': 4, 'property manager': 4, 'property management': 4, 'my office': 3, 'my business': 3 },
      setSide: 'commercial',
      answer: function () {
        return [
          ['For businesses we clean offices, retail spaces, restaurants and multi-site property portfolios, on a schedule built around your hours.'],
          ['Pricing is based on your facility\u2019s size, restrooms and service areas. You can see your price in under a minute, no account needed: ',
            L('comQuote'), '. Sites over 5,000 sq ft get special pricing with a custom quote' + largeSiteStart() + ': ', L('contact', 'send us a message'), '.']
        ];
      },
      chips: ['Plans & discounts', "What's included", 'Talk to the team']
    },
    {
      id: 'rental', priority: 5,
      words: { airbnb: 4, vrbo: 4, turnover: 4, rental: 3, guest: 2, guests: 2, checkout: 2, str: 2, listing: 2, linen: 2, linens: 2, sheets: 1, host: 2 },
      phrases: { 'vacation rental': 5, 'short term rental': 5, 'short term': 3, 'check out': 2, 'between guests': 5 },
      setSide: 'residential',
      answer: function () {
        return [
          ['Yes! We do vacation rental turnovers between check-out and check-in, and they\u2019re photo-documented so the place looks just like its listing photos.'],
          ['In the home estimator, choose \u201cVacation rental turnover\u201d to price it, including dirty linen changes: ', L('resQuote'), '.'],
          ['Managing several properties or need a custom schedule? ', L('contact', 'Send us a message'), '.']
        ];
      },
      chips: ['Service area', 'Book a cleaning']
    },
    {
      id: 'move', priority: 5,
      words: { move: 2, moving: 3, moveout: 4, movein: 4, vacate: 3, walkthrough: 3, lease: 2, landlord: 2, tenant: 2 },
      phrases: { 'move out': 5, 'move in': 5, 'moving out': 5, 'moving in': 5, 'end of lease': 5, 'security deposit': 3 },
      setSide: 'residential',
      answer: function () {
        return [
          ['We do move-in and move-out cleans: one deep clean of the empty home, every surface, ready for the walkthrough.'],
          ['It\u2019s booked as a one-time clean around your date. See your price here: ', L('resQuote'), '.']
        ];
      },
      chips: ["What's included", 'Book a cleaning']
    },
    {
      id: 'tiers', priority: 4,
      words: { included: 3, include: 3, includes: 3, tier: 3, essential: 2, preferred: 2, premium: 2, deep: 2,
        checklist: 3, difference: 2, standard: 1, baseboard: 1, cover: 1 },
      phrases: { 'whats included': 5, 'what is included': 5, 'what do you include': 5, 'deep clean': 4, 'deep cleaning': 4,
        'what comes with': 4, 'what does a': 2, 'difference between': 3 },
      answer: function (ctx) {
        if (sideOf(ctx) === 'commercial') {
          return [
            ['We have three tiers, and each includes everything in the one before it:'],
            ['\u2022 Essential: trash, restroom restock and sanitize, floors, surfaces, entry glass and break room',
             '\n\u2022 Preferred: adds interior glass, baseboards, detailed restrooms and high-touch disinfection',
             '\n\u2022 Premium: adds floor scrub and burnish, interior windows, vents, upholstery spot cleaning and more'],
            ['Full side-by-side list: ', L('comTiers'), '.']
          ];
        }
        return [
          ['We have three tiers, and each includes everything in the one before it:'],
          ['\u2022 Essential: kitchen, bathrooms, floors, dusting, mirrors, trash and high-touch surfaces',
           '\n\u2022 Preferred: adds baseboards, doors, cabinet fronts, ceiling fans and detailed kitchen and bath',
           '\n\u2022 Premium: our deepest clean, adding vents, blinds, door frames, wall spots, heavy buildup and appliance exteriors'],
          sideOf(ctx) === 'residential'
            ? ['Full side-by-side list: ', L('resTiers'), '.']
            : ['Full lists: ', L('resTiers'), '  \u00b7  ', L('comTiers')]
        ];
      },
      chips: ['Get a price', 'Add-ons']
    },
    {
      id: 'price', priority: 2,
      words: { price: 3, pricing: 3, cost: 3, costs: 3, charge: 3, rate: 3, rates: 3, quote: 3, estimate: 3, fee: 2, expensive: 3, cheap: 3, budget: 2, afford: 2, sqft: 2, dollar: 2 },
      phrases: { 'how much': 4, 'get a price': 4, 'square foot': 3, 'per hour': 3, 'per visit': 3, 'free quote': 4, 'free estimate': 4 },
      answer: function (ctx) {
        var side = sideOf(ctx);
        if (side === 'commercial') {
          return [
            ['There\u2019s no one-size price. It\u2019s based on your facility\u2019s size, restrooms and service areas. Our estimator shows your price in under a minute, no account needed: ', L('comQuote'), '.'],
            [(OFFER_RUNNING ? 'Recurring plans cost less per visit, and ' + COMMERCIAL_FIRST_MONTH : 'Recurring plans cost less per visit.') + ' Sites over 5,000 sq ft get special pricing with a custom quote' + largeSiteStart() + ': ', L('contact', 'send us a message'), '.']
          ];
        }
        if (side === 'residential') {
          return [
            ['There\u2019s no one-size price. It\u2019s based on your rooms and home size. Our estimator shows your exact price in under a minute, no account needed: ', L('resQuote'), '.'],
            [OFFER_RUNNING ? 'Recurring plans cost less per visit, and ' + HOME_FIRST_TIME : 'Recurring plans cost less per visit.']
          ];
        }
        return [
          ['Prices depend on the property, so our instant estimators give you an exact number in under a minute, no account needed:'],
          [L('resQuote'), '  \u00b7  ', L('comQuote')],
          [OFFER_RUNNING ? 'Recurring plans cost less per visit, and ' + NEW_CUSTOMER_OFFER : 'Recurring plans cost less per visit.']
        ];
      },
      chips: ['Plans & discounts', 'Book a cleaning']
    },
    {
      id: 'discount', priority: 4,
      words: { discount: 4, deal: 3, coupon: 4, promo: 4, promotion: 4, special: 2, save: 2, saving: 2, offer: 1, military: 2, veteran: 1, senior: 2 },
      phrases: { 'first time': 4, 'new customer': 4, 'promo code': 5, 'any deals': 4, 'military discount': 3 },
      answer: function (ctx) {
        var side = sideOf(ctx);
        return [
          [!OFFER_RUNNING ? 'Our new-customer offer ended December 7, but recurring plans still save you money.'
            : side === 'commercial' ? 'Right now ' + COMMERCIAL_FIRST_MONTH
            : side === 'residential' ? 'Right now ' + HOME_FIRST_TIME
            : 'Right now ' + NEW_CUSTOMER_OFFER],
          ['Recurring home visits are priced below a one-time clean, and plans save more on top: 5% biweekly, 7% monthly, 10% on a 6-month plan and 15% on a 12-month plan. You\u2019ll see the exact price before you book.'],
          side === 'commercial' ? [L('comQuote', 'Get My Free Quote'), OFFER_RUNNING ? ' to see your price with the offer.' : ' to see your price.']
            : side === 'residential' ? [L('resQuote', 'Get My Free Quote'), OFFER_RUNNING ? ' to see your price with the offer.' : ' to see your price.']
            : ['Get My Free Quote: ', L('resQuote'), '  \u00b7  ', L('comQuote')],
          ['Asking about another kind of discount? ', L('contact', 'Send us a message'), ' and the team will let you know.']
        ];
      },
      chips: ['Get a price', 'Cancellation policy']
    },
    {
      id: 'plans', priority: 3,
      words: { plan: 3, plans: 3, recurring: 4, subscription: 4, subscribe: 3, weekly: 3, biweekly: 4, monthly: 3, regular: 2,
        often: 2, frequency: 3, schedule: 1, contract: 5, commitment: 3 },
      phrases: { 'every week': 4, 'every other week': 4, 'once a month': 4, 'twice a month': 4, 'how often': 3, 'one time': 3, 'one time clean': 4 },
      answer: function (ctx) {
        var side = sideOf(ctx);
        var tail = ['No contracts are required on our no-commitment plans, and you can cancel anytime. 6- and 12-month plans save more in exchange for the commitment.'];
        if (side === 'commercial') {
          return [
            ['You can book a one-time clean or a recurring plan billed monthly, on the Essential, Preferred or Premium checklist. You choose how many visits a week on the pricing page.'],
            tail, ['Details: ', L('comPlans'), '.']
          ];
        }
        if (side === 'residential') {
          return [
            ['You can book a one-time clean or a recurring plan billed monthly, on the Essential, Preferred or Premium checklist. You choose how often we come on the pricing page: every week, every 2 weeks or every 4 weeks.'],
            tail, ['Details: ', L('resPlans'), '.']
          ];
        }
        return [
          ['You can book a one-time clean or a recurring plan, on the Essential, Preferred or Premium checklist. You choose how often we come on the pricing page.'],
          tail, [L('resPlans'), '  \u00b7  ', L('comPlans')]
        ];
      },
      chips: ['Plans & discounts', 'Cancellation policy']
    },
    {
      id: 'addons', priority: 4,
      words: { addon: 4, addons: 4, extra: 3, extras: 3, oven: 4, fridge: 4, refrigerator: 4, window: 3, windows: 3, blind: 3, blinds: 3,
        cabinet: 3, cabinets: 3, carpet: 3, carpets: 3, laundry: 4, patio: 3, balcony: 3, garage: 3, grout: 3, tile: 2,
        shower: 2, fan: 2, fixture: 2, sand: 2, upholstery: 2, degrease: 3, degreasing: 3, dumpster: 3 },
      phrases: { 'add on': 5, 'add ons': 5, 'inside the oven': 5, 'inside the fridge': 5, 'ceiling fan': 4, 'pressure wash': 5, 'pressure washing': 5,
        'power wash': 5, 'post construction': 5, 'after construction': 5, 'exterior window': 5 },
      answer: function (ctx) {
        if (sideOf(ctx) === 'commercial') {
          return [
            ['Business add-ons include post-construction cleanup, exterior windows, high/low dusting, restroom deep sanitizing, carpet extraction, kitchen degreasing and pressure washing.'],
            ['They\u2019re priced in the estimate by your space: ', L('comAddons'), '.']
          ];
        }
        return [
          ['Home add-ons include interior windows, blinds, baseboards and trim, inside the oven or fridge, cabinet fronts, carpet and tile deep cleaning, laundry, patio or balcony, garage sweep and heavy sand removal.'],
          ['You can add them to any one-time or recurring visit. Prices: ', L('resAddons'), '. For businesses: ', L('comAddons'), '.']
        ];
      },
      chips: ['Get a price', 'Book a cleaning']
    },
    {
      id: 'area', priority: 4,
      words: { area: 3, areas: 3, location: 3, locations: 3, serve: 3, service: 0, county: 2, near: 2, cities: 3, city: 3, travel: 2, zip: 2,
        where: 2, located: 3, okaloosa: 2, walton: 2, escambia: 2, bay: 1 },
      phrases: { 'service area': 5, 'do you come to': 4, 'do you serve': 5, 'where are you': 4, 'come out to': 3, 'emerald coast': 3, 'my area': 4 },
      answer: function () {
        return [
          ['We serve homes and businesses from Pensacola to Panama City Beach, including 30A: ' + SERVED_LABEL + '.'],
          [L('areas'), '. Not sure if your address is covered? ', L('contact', 'Send us a message'), ' and we\u2019ll check.']
        ];
      },
      chips: ['Get a price', 'Book a cleaning']
    },
    {
      id: 'book', priority: 3,
      words: { book: 4, booking: 4, appointment: 4, availability: 3, available: 3, slot: 3, slots: 3, opening: 2, openings: 2, start: 1, sign: 1, reserve: 3 },
      phrases: { 'book a cleaning': 5, 'schedule a cleaning': 5, 'when can you come': 5, 'how do i book': 5, 'how do i schedule': 5,
        'set up a cleaning': 5, 'sign up': 3, 'get started': 4, 'next week': 2 },
      answer: function (ctx) {
        var q = sideOf(ctx) === 'commercial' ? L('comQuote', 'Start with your business price')
          : sideOf(ctx) === 'residential' ? L('resQuote', 'Start with your home price') : null;
        return [
          ['Booking is online: get your price, create an account, then pick a day and time. ' + (FULLY_BOOKED_NOW ? 'We\u2019re fully booked through December 7, so the next open day is December 8. ' : '') + 'Bookings need at least 24 hours\u2019 notice, and each visit reserves a 4-hour window on the crew\u2019s schedule.'],
          q ? [q, '.'] : [L('resQuote'), '  \u00b7  ', L('comQuote')]
        ];
      },
      chips: ['Booking hours', 'Reschedule']
    },
    {
      id: 'reschedule', priority: 5,
      words: { reschedule: 5, rescheduling: 5, postpone: 4, skip: 3, change: 1, move: 0, delay: 2 },
      phrases: { 'change my appointment': 5, 'change the date': 5, 'change the time': 5, 'move my appointment': 5, 'different day': 4, 'skip a': 4 },
      answer: function () {
        return [
          ['You can reschedule yourself from ', L('account'), ' up until 24 hours before your visit. Recurring plans can skip and reschedule anytime.'],
          ['Inside 24 hours? Please ', L('contact', 'send us a message'), ' and the team will help.']
        ];
      }
    },
    {
      id: 'cancel', priority: 5,
      words: { cancel: 5, cancellation: 5, canceling: 5, cancelling: 5, refund: 4, refunds: 4, terminate: 4, quit: 2, stop: 2 },
      phrases: { 'cancellation policy': 6, 'cancel anytime': 5, 'get my money back': 5, 'stop service': 5 },
      answer: function () {
        return [
          ['No contracts, cancel anytime. For recurring service there\u2019s no notice period, and you\u2019re never charged for visits that haven\u2019t happened yet.'],
          ['A one-time clean cancelled before the visit is refunded minus a $50 cancellation fee. On a 6- or 12-month plan, cancelling early reconciles the extra discount against visits already done.'],
          ['Full terms are in the service agreement you see when booking. To cancel, ', L('contact', 'send us a message'), '.']
        ];
      }
    },
    {
      id: 'hours', priority: 4,
      words: { hours: 4, hour: 2, open: 3, close: 2, closed: 3, weekend: 3, weekends: 3, saturday: 3, sunday: 3, evening: 1, night: 2, early: 1, late: 1, time: 1, times: 2 },
      phrases: { 'what time': 4, 'business hours': 6, 'booking hours': 6, 'are you open': 5, 'what days': 4, 'after hours': 4 },
      answer: function () { return hoursAnswer(); },
      chips: ['Book a cleaning']
    },
    {
      id: 'sameday', priority: 5,
      words: { today: 4, tomorrow: 4, asap: 5, urgent: 5, emergency: 5, tonight: 4, sameday: 5, rush: 4, soon: 2, quickly: 2 },
      phrases: { 'same day': 6, 'right away': 5, 'last minute': 5, 'this weekend': 3 },
      answer: function () {
        return [
          FULLY_BOOKED_NOW
            ? ['We\u2019re fully booked through December 7, so the next open day is December 8. You can book December 8 or later online.']
            : ['Online bookings need at least 24 hours\u2019 notice. If you need us sooner, please ', L('contact', 'send us a message'), ' and the team will see what they can do.']
        ];
      }
    },
    {
      id: 'duration', priority: 4,
      words: { long: 1, duration: 4, take: 1, takes: 1 },
      phrases: { 'how long': 5, 'how many hours': 5, 'how long does': 6, 'take to clean': 4 },
      answer: function () {
        return [
          ['Each visit reserves a 4-hour window on our crew\u2019s schedule. How long the clean itself takes depends on the size of the property and the tier you pick.']
        ];
      }
    },
    {
      id: 'pets', priority: 5,
      words: { pet: 4, pets: 4, dog: 4, dogs: 4, cat: 4, cats: 4, puppy: 4, animal: 3, animals: 3, fur: 3 },
      phrases: { 'pet hair': 6, 'pet friendly': 6 },
      answer: function () {
        return [
          ['Pets are no problem. Just tell us about them in the estimator, which asks about pets, and add any notes (like keeping a pet in another room).'],
          ['Heavy pet hair can be added as an extra, and our Preferred home plan is made for busy family homes with pets.']
        ];
      }
    },
    {
      id: 'access', priority: 4,
      words: { key: 3, keys: 3, code: 2, lockbox: 4, gate: 3, door: 1, entry: 2, home: 0, alarm: 3 },
      phrases: { 'do i need to be home': 6, 'be home': 4, 'be there': 4, 'need to be there': 6, 'let you in': 5, 'get in': 3, 'gate code': 6, 'door code': 6 },
      answer: function () {
        return [
          ['You don\u2019t have to wait around, as long as we can get in at the scheduled time. Leave keys, a code or instructions in the notes when you book (the form has a spot for gate codes, pets and areas to avoid).'],
          ['If the crew can\u2019t get in, a lockout fee may apply, so double-check the details.']
        ];
      }
    },
    {
      id: 'payment', priority: 4,
      words: { pay: 4, payment: 4, payments: 4, card: 3, credit: 3, debit: 3, cash: 4, check: 1, venmo: 4, zelle: 4, invoice: 3, billing: 3, bill: 2, charged: 3, tip: 2, tipping: 3 },
      phrases: { 'how do i pay': 6, 'when do i pay': 6, 'payment method': 6, 'pay online': 5 },
      answer: function () {
        return [
          ['You pay securely online when you book. Recurring plans are charged automatically on the billing schedule you pick, using the payment method on file.'],
          ['Asking about another way to pay? ', L('contact', 'Send us a message'), '.']
        ];
      }
    },
    {
      id: 'about', priority: 3,
      words: { veteran: 3, family: 2, owned: 2, about: 1, who: 1, local: 2, story: 2, trust: 2, trustworthy: 3, reliable: 2, reviews: 3, review: 3 },
      phrases: { 'who are you': 4, 'about you': 4, 'veteran owned': 5, 'tell me about': 3, 'are you local': 5 },
      answer: function () {
        return [
          ['Gulf ProClean is a veteran-owned, family-operated cleaning company serving homes and businesses from Pensacola to Panama City Beach. No contracts, and you can cancel anytime.'],
          ['You can see our before-and-afters and reviews through the links at the bottom of the page.']
        ];
      }
    },
    {
      id: 'contact', priority: 3,
      words: { contact: 4, phone: 4, call: 3, email: 4, number: 3, reach: 3, text: 2, message: 2 },
      phrases: { 'phone number': 6, 'get in touch': 6, 'contact you': 6, 'email address': 5, 'call you': 5 },
      answer: function () {
        return [['You can ', L('contact', 'send us a message here'), ', and the team will get back to you.']];
      }
    },
    {
      id: 'account', priority: 4,
      words: { login: 4, log: 1, account: 3, password: 4, signin: 4 },
      phrases: { 'log in': 5, 'sign in': 5, 'my account': 5, 'my bookings': 5, 'forgot password': 6 },
      answer: function () {
        return [['You can see and manage your bookings in ', L('account'), '. Trouble signing in? ', L('contact', 'Send us a message'), '.']];
      }
    },
    {
      id: 'jobs', priority: 5,
      words: { job: 4, jobs: 4, hiring: 5, hire: 3, career: 4, careers: 4, work: 2, apply: 4, employment: 5, position: 3, cleaner: 1 },
      phrases: { 'work for you': 6, 'are you hiring': 6, 'join your team': 6, 'job opening': 6 },
      answer: function () {
        return [['Thanks for your interest! Open roles and the application are here: ', L('careers'), '.']];
      }
    },
    {
      id: 'vendor', priority: 5,
      words: { vendor: 5, vendors: 5, subcontractor: 5, subcontract: 5, supplier: 4, partner: 3, bid: 3, trade: 2 },
      phrases: { 'sub contractor': 5, 'work with you': 3 },
      answer: function () {
        return [['Trade partners and subcontractors can find details and submit pricing here: ', L('vendors'), '.']];
      }
    },
    {
      id: 'complaint', priority: 7,
      words: { complaint: 6, complain: 6, unhappy: 6, disappointed: 6, damage: 5, damaged: 5, broke: 5, broken: 4, missed: 4, issue: 3,
        problem: 3, bad: 3, terrible: 6, awful: 6, rude: 6, late: 2, stolen: 6, missing: 4, dirty: 2, angry: 6, upset: 6, worst: 6 },
      phrases: { 'not happy': 6, 'not clean': 5, 'didnt show': 6, 'no show': 6, 'never showed': 6, 'not satisfied': 6, 'wasnt cleaned': 6 },
      answer: function () {
        return [
          [pick(['I\u2019m really sorry about that.', 'I\u2019m sorry to hear that.']) + ' This is one for our team, so they can look into it and make it right.'],
          ['Please ', L('contact', 'send us a message'), ' with what happened.']
        ];
      }
    },
    {
      // Things the site doesn't state. Never guess: hand off.
      id: 'ask_team', priority: 5,
      words: { supplies: 5, supply: 4, products: 4, product: 3, chemicals: 5, chemical: 5, equipment: 4, vacuum: 3, insured: 6, insurance: 6,
        bonded: 6, licensed: 5, license: 4, background: 5, green: 2, eco: 5, organic: 4, nontoxic: 5, toxic: 4, allergy: 5, allergies: 5,
        mold: 6, biohazard: 6, hoarding: 6, hoarder: 6, bedbugs: 6, bugs: 3, smoke: 3, fire: 3, flood: 4, custom: 4, contract: 0,
        guarantee: 4, satisfaction: 4, spanish: 4 },
      phrases: { 'bring supplies': 6, 'own supplies': 6, 'background check': 6, 'eco friendly': 6, 'pet safe': 5, 'kid safe': 5,
        'bed bugs': 6, 'special request': 6, 'custom quote': 6, 'large property': 5, 'big house': 3 },
      answer: function () {
        return [
          [pick(['Good question!', 'Great question.']) + ' I don\u2019t want to give you a wrong answer on that one, so our team will answer it directly.'],
          [L('contact'), '.']
        ];
      }
    }
  ];

  var TOPIC_BY_ID = {};
  for (var ti = 0; ti < TOPICS.length; ti++) TOPIC_BY_ID[TOPICS[ti].id] = TOPICS[ti];

  // Quick-reply chips: the visible label and the topic it opens.
  var CHIPS = {
    'Get a price': 'price', 'Service area': 'area', 'Book a cleaning': 'book', "What's included": 'tiers',
    'Plans & discounts': 'plans', 'Add-ons': 'addons', 'Cancellation policy': 'cancel', 'Booking hours': 'hours',
    'Reschedule': 'reschedule', 'Talk to the team': 'contact', 'For my home': 'residential', 'For my business': 'commercial'
  };
  var START_CHIPS = ['Get a price', 'Service area', "What's included", 'Book a cleaning', 'Talk to the team'];

  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  var SPANISH = ['hola', 'precio', 'precios', 'cuanto', 'cuesta', 'limpieza', 'limpiar', 'casa', 'oficina', 'gracias', 'necesito',
    'quiero', 'buenos', 'buenas', 'ustedes', 'servicio', 'servicios', 'cuando', 'donde', 'hablan', 'espanol', 'por', 'favor', 'tienen'];

  function looksSpanish(tokens) {
    var n = 0;
    for (var i = 0; i < tokens.length; i++) if (SPANISH.indexOf(tokens[i]) !== -1) n++;
    return n >= 2 || (tokens.length <= 3 && (tokens[0] === 'hola' || hasPhrase(' ' + tokens.join(' ') + ' ', 'buenos dias')));
  }

  // Returns the place named, or null.
  function findPlace(padded, list) {
    for (var i = 0; i < list.length; i++) if (hasPhrase(padded, list[i])) return list[i];
    return null;
  }
  function titleCase(s) {
    if (s === 'fwb' || s === 'pcb' || s === '30a') return s.toUpperCase();
    return s.replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
  }

  var PRIVATE_INFO = /[^\s@]+@[^\s@]+\.[a-z]{2,}|\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b|\b\d{3,6}\s+[a-z]+\s+(st|street|ave|avenue|rd|road|dr|drive|blvd|ln|lane|ct|court|way|pkwy|hwy)\b/i;

  function scoreTopics(text) {
    var norm = normalize(text);
    var tokens = norm ? norm.split(' ').map(stem) : [];
    var raw = norm ? norm.split(' ') : [];
    var padded = ' ' + norm + ' ';
    var best = null, bestScore = 0;
    for (var i = 0; i < TOPICS.length; i++) {
      var t = TOPICS[i], s = 0, w, p;
      for (w in t.words) {
        if (!t.words[w]) continue;
        if (hasWord(tokens, stem(w)) || hasWord(raw, w)) s += t.words[w];
      }
      for (p in t.phrases) if (hasPhrase(padded, p)) s += t.phrases[p];
      if (s > bestScore || (s === bestScore && s > 0 && best && t.priority > best.priority)) { best = t; bestScore = s; }
    }
    return { topic: bestScore >= 3 ? best : null, score: bestScore, tokens: tokens, raw: raw, padded: padded };
  }

  // -- Plan comparisons ------------------------------------------------------
  // Answers "Essential vs Preferred?", "which plan for a 3-bedroom?" or
  // "monthly vs one-time?" with a short side-by-side and, when the visitor
  // says enough, a suggested pick.
  //
  // Where the words come from (test-chat-assistant.mjs fails if they drift):
  //   - TIER_ITEMS: the "Included" lists on the tier pages (ServiceTiers in
  //     residential-sections.jsx / commercial-sections.jsx), copied verbatim.
  //   - TIER_AUDIENCE: the "who it's for" line on each plan card (Plans in
  //     the same files), copied verbatim.
  //   - RANGE_PROPERTIES: the sample properties the pages' ballpark ranges use
  //     (PRICING_RANGE_PROPERTIES in gulfproclean-shared.jsx).
  // Prices are never stored here. They're computed live from window.GPC_PRICING
  // (pricing-model.js), exactly as the pages compute their ballpark ranges, so
  // the chat shows the same numbers as the site and follows any price change.
  // If the pricing engine isn't loaded, the answer leaves prices out.

  var TIER_NAMES = ['Essential', 'Preferred', 'Premium'];
  var TIER_ITEMS = {
    residential: {
      Essential: ['Kitchen surfaces', 'Bathrooms', 'Floors', 'Dusting', 'Countertops', 'Mirrors', 'Sinks', 'Toilets', 'General tidying', 'Trash', 'High-touch surfaces'],
      Preferred: ['Baseboards', 'Doors', 'Cabinet fronts', 'Ceiling fans', 'Detailed dusting', 'Under/behind accessible furniture', 'Detailed bathroom & kitchen'],
      Premium: ['External kitchen appliances', 'Detailed baseboards', 'Vents', 'Blinds', 'Door frames', 'Wall spot cleaning', 'Heavy buildup', 'Detailed fixtures', 'Interior cabinets where applicable']
    },
    commercial: {
      Essential: ['Trash & recycling', 'Restroom restock & sanitize', 'Floors (vacuum/mop)', 'Surface wipe-down', 'Entryway & glass doors', 'Break room surfaces', 'Dusting reachable surfaces'],
      Preferred: ['Interior glass & partitions', 'Baseboards', 'Detailed restroom fixtures', 'High-touch disinfection', 'Kitchen/break room appliance exteriors', 'Window sills'],
      Premium: ['Floor scrub & burnish', 'Interior windows', 'Vents & light fixtures', 'Upholstery spot clean', 'Detailed baseboards & corners', 'Behind/under movable furniture', 'Restroom grout & fixture detail']
    }
  };
  var TIER_AUDIENCE = {
    residential: {
      Essential: 'Second homes \u00b7 Snowbirds \u00b7 Light-use',
      Preferred: 'Families \u00b7 Primary residences \u00b7 Pets',
      Premium: 'Luxury homes \u00b7 Executives \u00b7 High-use'
    },
    commercial: {
      Essential: 'Small offices \u00b7 Light traffic',
      Preferred: 'Restaurants \u00b7 Multi-tenant \u00b7 Daily traffic',
      Premium: 'High-traffic sites \u00b7 Portfolios'
    }
  };
  var RANGE_PROPERTIES = {
    residential: {
      small: { bedrooms: 1, fullBaths: 1, halfBaths: 0, kitchens: 1, livingAreas: 1, sqft: 700 },
      large: { bedrooms: 5, fullBaths: 3, halfBaths: 1, kitchens: 1, livingAreas: 2, sqft: 3500 }
    },
    commercial: {
      small: { sqft: 1500, restrooms: 2, breakRooms: 1, offices: 4, entrances: 1 },
      large: { sqft: 5000, restrooms: 6, breakRooms: 2, offices: 15, entrances: 3 }
    }
  };
  // Billing options as the quote pages list them, in months, and the
  // fallback discount ladder if the pricing engine isn't loaded.
  var BILLING = [
    { months: 0.5, label: 'biweekly' }, { months: 1, label: 'monthly' },
    { months: 6, label: 'on a 6-month plan' }, { months: 12, label: 'on a 12-month plan' }
  ];
  var FALLBACK_DISCOUNT = { 0.5: 0.05, 1: 0.07, 6: 0.10, 12: 0.15 };

  function pricing() {
    var g = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : null);
    var p = g && g.GPC_PRICING;
    return p && typeof p.quote === 'function' ? p : null;
  }
  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  // Where a custom quote for a site over 5,000 sq ft starts, from the same
  // rates the commercial tier page shows, or '' without the pricing engine.
  function largeSiteStart() {
    var p = pricing(), r = p && p.COMMERCIAL_LARGE_SITE_RATES && p.COMMERCIAL_LARGE_SITE_RATES['Standard office'];
    if (!r) return '';
    return ', starting at $' + r.weekly.toFixed(3).replace(/0$/, '') + ' a sq ft per visit for a weekly office, less for more visits a week';
  }

  // The same ballpark the tier pages show, or null.
  function tierRange(side, tier) {
    var p = pricing(), props = RANGE_PROPERTIES[side];
    if (!p || !props) return null;
    try {
      var a = p.quote(side, props.small, tier).price;
      var b = p.quote(side, props.large, tier).price;
      if (!isFinite(a) || !isFinite(b) || a <= 0 || b <= 0) return null;
      return money(Math.min(a, b)) + '\u2013' + money(Math.max(a, b));
    } catch (e) { return null; }
  }
  function discountFor(months) {
    var p = pricing();
    if (p && typeof p.monthlyDiscountFor === 'function') {
      var d = p.monthlyDiscountFor(months);
      if (isFinite(d) && d >= 0 && d < 1) return d;
    }
    return FALLBACK_DISCOUNT[months];
  }
  function listAll(items) {
    var all = items.map(function (s) { return s.toLowerCase(); });
    return all.length < 2 ? all.join('') : all.slice(0, -1).join(', ') + ' and ' + all[all.length - 1];
  }
  function audienceText(side, tier) {
    var parts = TIER_AUDIENCE[side][tier].split(' \u00b7 ').map(function (s) { return s.toLowerCase().replace(/-use$/, ' use'); });
    if (parts.length === 1) return parts[0];
    return parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
  }

  var BUSINESS_RE = /\b(office|offices|business|businesses|restaurant|restaurants|retail|store|stores|shop|warehouse|commercial|facility|facilities|tenant|tenants|workplace|company|clinic|portfolio|portfolios)\b/;
  var HOME_RE = /\b(home|homes|house|houses|condo|condos|apartment|townhouse|bedroom|bedrooms|bed|br|residential|family|kids|pets|dog|dogs|cat|cats|airbnb|vrbo|rental|rentals)\b/;
  var RENTAL_RE = /\b(airbnb|vrbo|rental|rentals|turnover|turnovers|guests|str)\b/;

  function compareSide(norm, ctx) {
    if (BUSINESS_RE.test(norm)) return 'commercial';
    if (HOME_RE.test(norm)) return 'residential';
    return ctx.side === 'commercial' ? 'commercial' : ctx.side === 'residential' ? 'residential' : null;
  }

  function tiersNamed(norm) {
    var out = [];
    if (/\b(essential|basic|standard)\b/.test(norm) || /\bregular (clean|cleaning)\b/.test(norm)) out.push('Essential');
    if (/\bpreferred\b/.test(norm)) out.push('Preferred');
    if (/\b(premium|deepest|deep)\b/.test(norm)) out.push('Premium');
    return out;
  }
  var FREQ_RE = [
    ['one-time', /\b(one time|onetime|one off|single visit|just once)\b/],
    ['weekly', /\b(weekly|every week|once a week)\b/],
    ['biweekly', /\b(biweekly|bi weekly|every other week|every two weeks|every 2 weeks|twice a month)\b/],
    ['monthly', /\b(monthly|once a month|every month)\b/],
    ['recurring', /\b(recurring|subscription|subscribe|ongoing)\b/],
    ['long', /\b(6 month|six month|12 month|twelve month|yearly|annual|year long)\b/]
  ];
  function freqsNamed(norm) {
    var out = [];
    for (var i = 0; i < FREQ_RE.length; i++) if (FREQ_RE[i][1].test(norm)) out.push(FREQ_RE[i][0]);
    return out;
  }

  // Is this a request to compare or choose? Needs both a comparing phrase and
  // something plan-shaped, so "which areas do you serve" doesn't count.
  var COMPARE_RE = /\b(vs|versus|compare|compared|comparing|comparison|difference|differences|different|better|recommend|recommendation|suggest|worth it|right for|best for|best option|best plan|which one|which plan|which tier|which package|which option|what plan|what tier|what package|should i (get|choose|pick|go with|book)|help me (choose|pick|decide))\b/;
  var PLANISH_RE = /\b(plan|plans|tier|tiers|package|packages|option|options|level|levels|essential|preferred|premium|basic|standard|deep|one time|onetime|weekly|biweekly|monthly|recurring|subscription|service|services|clean|cleaning)\b/;

  function isCompareRequest(norm) {
    var tiers = tiersNamed(norm), freqs = freqsNamed(norm);
    if (tiers.length >= 2) return true;
    if (freqs.length >= 2 && /\b(vs|versus|or|compare|difference|better|which)\b/.test(norm)) return true;
    return COMPARE_RE.test(norm) && PLANISH_RE.test(norm);
  }

  // What the visitor told us, matched against who each tier is for on the
  // plan cards. Strongest need wins: a deep reset beats everyday family use,
  // which beats light use.
  var CUES = {
    residential: [
      ['Premium', /\b(luxury|executive|high use|heavy use|heavy|buildup|build up|deep clean|deepest|deep cleaning|filthy|very dirty|really dirty|neglected|hasnt been cleaned|havent cleaned|not been cleaned in)\b/,
        'it\u2019s our deepest clean, made for heavy buildup and high-use homes'],
      ['Preferred', /\b(pet|pets|dog|dogs|cat|cats|kid|kids|child|children|family|families|baby|toddler|primary|main home|main house|live in|full time|everyday)\b/,
        'it\u2019s aimed at families, primary homes and homes with pets'],
      ['Essential', /\b(second home|vacation home|snowbird|snowbirds|light use|lightly used|rarely|barely use|just me|live alone|by myself|single person|small apartment|studio|keep it tidy|maintenance)\b/,
        'it covers the core clean, which suits second homes and light use']
    ],
    commercial: [
      ['Premium', /\b(high traffic|heavy traffic|portfolio|portfolios|multiple locations|several locations|multi site|multiple sites|many sites|large facility|floor scrub|burnish)\b/,
        'it\u2019s built for high-traffic sites and multi-site portfolios'],
      ['Preferred', /\b(restaurant|restaurants|multi tenant|tenants|daily traffic|busy|customers all day|break room)\b/,
        'it\u2019s aimed at restaurants, multi-tenant buildings and daily traffic'],
      ['Essential', /\b(small office|small business|retail|store|shop|light traffic|few people|small team|startup)\b/,
        'it covers the essentials for small offices and light traffic']
    ]
  };
  function pickFor(side, norm) {
    var list = CUES[side] || [];
    for (var i = 0; i < list.length; i++) if (list[i][1].test(norm)) return { tier: list[i][0], why: list[i][2] };
    return null;
  }
  function freqPick(norm) {
    if (/\b(move out|move in|moving|one time|just once|single visit|before guests|party|event|open house|listing photos)\b/.test(norm)) {
      return 'For a single occasion like a move or an event, a one-time clean fits.';
    }
    if (/\b(every week|weekly|every other week|biweekly|twice a month|once a month|monthly|regularly|ongoing|keep it clean|keep it up)\b/.test(norm)) {
      return 'Since you want it kept up regularly, a recurring plan costs less per visit than booking one-time cleans.';
    }
    return null;
  }

  function quoteNudge(side, pricesShown) {
    var q = side === 'commercial' ? L('comQuote') : L('resQuote');
    var span = side === 'commercial' ? 'a small office to a large facility' : 'a small studio to a large home';
    return [pricesShown ? 'Prices are one-time ballparks for ' + span + ', not a final price. ' : '',
      'Your exact price takes under a minute, no account needed: ', q, '.'];
  }

  function tierCompareAnswer(ctx, norm, side, onlyTiers) {
    var tiers = onlyTiers && onlyTiers.length >= 2 ? onlyTiers : TIER_NAMES;
    var isRental = side === 'residential' && RENTAL_RE.test(norm);
    var bubbles = [];
    bubbles.push([tiers.length === 3
      ? 'Here\u2019s how our ' + (side === 'commercial' ? 'business' : 'home') + ' cleaning tiers compare. Each one includes everything in the tier before it:'
      : 'Here\u2019s ' + tiers.join(' vs ') + (side === 'commercial' ? ' for a business' : ' for a home') + ':']);
    for (var i = 0; i < tiers.length; i++) {
      var t = tiers[i], idx = TIER_NAMES.indexOf(t);
      var what = idx === 0 ? 'includes ' + listAll(TIER_ITEMS[side][t])
        : 'everything in ' + TIER_NAMES[idx - 1] + ', plus ' + listAll(TIER_ITEMS[side][t]);
      var range = tierRange(side, t);
      bubbles.push([t + ': ' + what.charAt(0).toUpperCase() + what.slice(1) + '. Best for ' + audienceText(side, t) + '.' +
        (range ? ' About ' + range + ' a visit.' : '')]);
    }
    var p = pickFor(side, norm);
    if (p && tiers.indexOf(p.tier) === -1) p = null;
    // "What's the difference between a deep and a regular clean?" asks what
    // differs, not which to buy: don't turn the word "deep" into a pick.
    if (p && /\b(difference|differences|vs|versus|compare|comparison)\b/.test(norm) && tiersNamed(norm).indexOf(p.tier) !== -1) p = null;
    var f = freqPick(norm);
    if (isRental) {
      bubbles.push(['For a vacation rental, guest turnovers are priced on their own. Choose \u201cVacation rental turnover\u201d on ', L('resQuote', 'the home price page'), '.']);
    } else if (p) {
      bubbles.push(['My pick for you: ' + p.tier + ', since ' + p.why + '.' + (f ? ' ' + f : '')]);
    } else {
      if (f) bubbles.push([f]);
      bubbles.push([side === 'commercial'
        ? 'Tell me the type of business and how busy it gets, and I\u2019ll suggest one.'
        : 'Size changes the price, not the tier. Tell me if it\u2019s your main home or a second home, and about pets or buildup, and I\u2019ll suggest one.']);
    }
    bubbles.push(quoteNudge(side, !!tierRange(side, tiers[0])));
    ctx.compare = { side: side };
    return bubbles;
  }

  function freqCompareAnswer(ctx, norm, side) {
    var ladder = BILLING.map(function (b) { return Math.round(discountFor(b.months) * 100) + '% ' + b.label; });
    var bubbles = [
      ['One-time: a single visit at the standard price, with no commitment. Good for a move, a deep clean before guests or an event.'],
      ['Recurring: billed monthly, and you can skip or reschedule anytime. Each visit costs less than the one-time price: ' +
        ladder.slice(0, -1).join(', ') + ' and ' + ladder[ladder.length - 1] + '.'],
      ['Biweekly and monthly plans have no contract. The 6- and 12-month plans save more in exchange for the commitment.']
    ];
    var f = freqPick(norm);
    bubbles.push([f || 'If you\u2019d want us back more than once, recurring is the better value. Just one visit? Go one-time.']);
    if (OFFER_RUNNING) bubbles.push(['New customers also get 50% off their first visit on a biweekly or monthly plan by December 7.']);
    bubbles.push(quoteNudge(side || 'residential', false));
    ctx.compare = { side: side || 'residential' };
    return bubbles;
  }

  // Entry point for a comparison question (only when a visitor asks; no chip offers it).
  function compareAnswer(ctx, text) {
    var norm = normalize(text);
    var side = compareSide(norm, ctx);
    var tiers = tiersNamed(norm), freqs = freqsNamed(norm);
    var asksTier = /\b(tier|tiers|level|levels|package|packages)\b/.test(norm) || !!pickFor(side || 'residential', norm);
    if (!tiers.length && freqs.length && !asksTier) {
      if (side) ctx.side = side;
      return freqCompareAnswer(ctx, norm, side);
    }
    var bubbles = tierCompareAnswer(ctx, norm, side || 'residential', tiers);
    if (side) ctx.side = side;
    else bubbles.push(['Comparing for a business? ', L('comTiers'), '.']);
    return bubbles;
  }

  // A follow-up right after a comparison ("it's our main home and we have 2
  // dogs") gets the suggested pick, not a generic answer about pets.
  function compareFollowUp(ctx, text) {
    if (!ctx.compare) return null;
    var norm = normalize(text);
    var side = BUSINESS_RE.test(norm) ? 'commercial' : ctx.compare.side;
    var p = pickFor(side, norm);
    var f = freqPick(norm);
    if (!p && !f) return null;
    var bubbles = [];
    if (p) {
      var range = tierRange(side, p.tier);
      bubbles.push(['Then I\u2019d go with ' + p.tier + ', since ' + p.why + '.' + (range ? ' It runs about ' + range + ' a visit one-time.' : '')]);
    }
    if (f) bubbles.push([f]);
    bubbles.push(quoteNudge(side, !!(p && tierRange(side, p.tier))));
    return bubbles;
  }

  var COMPARE_TOPIC = {
    id: 'compare', priority: 6, words: {}, phrases: {},
    answer: compareAnswer,
    chips: ['Plans & discounts', 'Book a cleaning']
  };

  TOPIC_BY_ID.compare = COMPARE_TOPIC;

  // When a question names a service and a served place, answer both parts.
  var SERVICE_IN_PLACE = {
    rental: 'vacation rental cleaning',
    move: 'move-in and move-out cleaning',
    residential: 'home cleaning',
    commercial: 'commercial cleaning'
  };

  // The whole brain: text in, bubbles out. Pure apart from ctx, so it can be
  // tested in Node. ctx = { side: 'residential' | 'commercial' | null, misses: 0 }
  function reply(text, ctx) {
    ctx = ctx || { side: null, misses: 0 };
    var out = { bubbles: [], chips: null, topic: null };
    var m = scoreTopics(text);

    if (looksSpanish(m.raw)) {
      out.topic = 'spanish';
      out.bubbles = [['\u00a1Hola! Por ahora solo respondo en ingl\u00e9s. Puedes escribirnos aqu\u00ed: ', L('contact', 'Enviar un mensaje'), '.']];
      return out;
    }

    var privateNote = PRIVATE_INFO.test(String(text || ''))
      ? ['Just a heads-up: please don\u2019t share personal details like your phone, email, address or card number in this chat. To have the team follow up with you, ', L('contact', 'use our contact form'), '.']
      : null;

    // Comparing or choosing between plans gets a side-by-side, and the next
    // message, if it says something about the property, gets a pick.
    var NOT_COMPARE = { complaint: 1, cancel: 1, reschedule: 1, jobs: 1, vendor: 1, account: 1, contact: 1 };
    var norm = m.padded.trim();
    var leaving = /\b(cancel|cancellation|refund|complaint|complain|reschedule|unhappy)\b/.test(norm);
    if (!leaving && !(m.topic && NOT_COMPARE[m.topic.id]) && isCompareRequest(norm)) {
      ctx.misses = 0;
      out.topic = 'compare';
      out.bubbles = compareAnswer(ctx, text);
      out.chips = COMPARE_TOPIC.chips;
      if (privateNote) out.bubbles.unshift(privateNote);
      return out;
    }
    var FOLLOWS_COMPARE = { pets: 1, residential: 1, commercial: 1, services: 1, move: 1, tiers: 1, plans: 1, rental: 1 };
    if (ctx.compare && (!m.topic || m.score < 5 || FOLLOWS_COMPARE[m.topic.id])) {
      var follow = compareFollowUp(ctx, text);
      if (follow) {
        ctx.misses = 0;
        out.topic = 'compare';
        out.bubbles = follow;
        out.chips = ['Book a cleaning', 'Talk to the team'];
        if (privateNote) out.bubbles.unshift(privateNote);
        return out;
      }
    }
    ctx.compare = null;

    // A place name answers the service-area question directly.
    var served = findPlace(m.padded, SERVED);
    var nearby = served ? null : findPlace(m.padded, NEARBY);
    var topic = m.topic;
    var areaish = topic && (topic.id === 'area' || topic.id === 'services' || topic.id === 'residential' || topic.id === 'commercial' || topic.id === 'rental' || topic.id === 'move');
    if ((served || nearby) && (!topic || areaish || m.score < 5)) {
      out.topic = 'area';
      if (served) {
        var kind = topic && SERVICE_IN_PLACE[topic.id];
        out.bubbles = [[kind
            ? 'Yes, we do ' + kind + ' in ' + titleCase(served) + '. Our service area runs from Pensacola to Panama City Beach.'
            : 'Yes, ' + titleCase(served) + ' is in our service area, which runs from Pensacola to Panama City Beach, including 30A.'],
          ['Want to see your price? ', L('resQuote'), '  \u00b7  ', L('comQuote')]];
      } else {
        out.bubbles = [[titleCase(nearby) + ' isn\u2019t on the list of areas our site names, which runs from Pensacola to Panama City Beach. ',
          L('contact', 'Send us a message'), ' and the team will tell you if they can get there.']];
      }
      if (privateNote) out.bubbles.unshift(privateNote);
      ctx.misses = 0;
      return out;
    }

    if (!topic) {
      ctx.misses = (ctx.misses || 0) + 1;
      out.topic = 'fallback';
      out.bubbles = ctx.misses >= 2
        ? [['Sorry, I\u2019m still not sure I can help with that one. Our team can help: ', L('contact'), '.']]
        : [[pick(['Hmm, I\u2019m not sure I have a good answer for that one.', 'That one\u2019s a bit beyond what I can answer here.']) +
            ' I can help with services, pricing, service area, plans and booking. For anything else, ', L('contact', 'send our team a message'), '.']];
      out.chips = START_CHIPS;
      if (privateNote) out.bubbles.unshift(privateNote);
      return out;
    }

    ctx.misses = 0;
    if (topic.setSide) ctx.side = topic.setSide;
    out.topic = topic.id;
    out.bubbles = topic.answer(ctx, text);
    out.chips = topic.chips || null;
    if (privateNote && out.bubbles && out.bubbles.then === undefined) out.bubbles.unshift(privateNote);
    else if (privateNote) out.privateNote = privateNote;
    return out;
  }

  function replyForChip(label, ctx) {
    var id = CHIPS[label];
    var topic = TOPIC_BY_ID[id];
    if (!topic) return reply(label, ctx);
    if (id !== 'compare') ctx.compare = null;
    if (topic.setSide) ctx.side = topic.setSide;
    ctx.misses = 0;
    return { bubbles: topic.answer(ctx, label), chips: topic.chips || null, topic: id };
  }

  // -- Booking hours (read live from the same API the booking page uses) ---

  var DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  var DAY_NAMES = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
  function clock(hhmm) {
    var m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ''));
    if (!m) return null;
    var h = Number(m[1]), min = m[2];
    if (h > 23) return null;
    var ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return h + (min === '00' ? '' : ':' + min) + ' ' + ap;
  }
  function formatHours(days) {
    if (!days || typeof days !== 'object') return null;
    var groups = [];
    for (var i = 0; i < DAY_KEYS.length; i++) {
      var d = days[DAY_KEYS[i]];
      var label = d && d.enabled && clock(d.start) && clock(d.end) ? clock(d.start) + '\u2013' + clock(d.end) : 'Closed';
      var last = groups[groups.length - 1];
      if (last && last.label === label) last.to = DAY_KEYS[i];
      else groups.push({ from: DAY_KEYS[i], to: DAY_KEYS[i], label: label });
    }
    if (groups.every(function (g) { return g.label === 'Closed'; })) return null;
    return groups.map(function (g) {
      var name = g.from === g.to ? DAY_NAMES[g.from] : DAY_NAMES[g.from] + '\u2013' + DAY_NAMES[g.to];
      return name + ': ' + g.label;
    }).join('\n');
  }
  function hoursFallback() {
    return [['You\u2019ll see every open day and time when you pick your visit during booking. Bookings need at least 24 hours\u2019 notice.'],
      ['Questions about timing? ', L('contact', 'Send us a message'), '.']];
  }
  function hoursAnswer() {
    if (typeof fetch !== 'function') return hoursFallback();
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 4000) : null;
    var p = fetch('/api/schedule', { credentials: 'omit', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var text = data && formatHours(data.days);
        if (!text) return hoursFallback();
        return [['Here are the days and times we take bookings:'], [text],
          ['Bookings need at least 24 hours\u2019 notice, and you pick your exact start time when you book.']];
      })
      .catch(function () { return hoursFallback(); });
    p.then(function () { if (timer) clearTimeout(timer); });
    return p;
  }

  // -- Interface ---------------------------------------------------------------

  var LOGO =
    '<svg width="22" height="22" viewBox="0 0 28 28" fill="none" aria-hidden="true" focusable="false">' +
    '<circle cx="14" cy="14" r="12.5" stroke="' + GOLD + '" stroke-width="1.5"/>' +
    '<circle cx="14" cy="7.4" r="1.7" stroke="' + GOLD + '" stroke-width="1.5"/>' +
    '<path d="M14 9.1V20.5M9.4 11.6h9.2M6.8 15.2c0 3.9 3.2 6.5 7.2 6.5s7.2-2.6 7.2-6.5" stroke="' + GOLD + '" stroke-width="1.7" stroke-linecap="round"/>' +
    '</svg>';
  var CHAT_ICON =
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">' +
    '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5v-8z" fill="' + NAVY + '"/>' +
    '<circle cx="8.5" cy="9.6" r="1.2" fill="' + GOLD + '"/><circle cx="12" cy="9.6" r="1.2" fill="' + GOLD + '"/><circle cx="15.5" cy="9.6" r="1.2" fill="' + GOLD + '"/></svg>';
  var CLOSE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  var SEND_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3.4 20.4l17.4-7.6c.8-.4.8-1.5 0-1.8L3.4 3.6c-.7-.3-1.4.3-1.2 1l1.8 6.4 9 1-9 1-1.8 6.4c-.2.7.5 1.3 1.2 1z" fill="currentColor"/></svg>';

  var CSS =
    '.gpc-chat-launch{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));z-index:2147483000;display:flex;align-items:center;gap:8px;border:0;cursor:pointer;background:linear-gradient(135deg,' + GOLD + ',#d9a94a);color:' + NAVY + ';font:600 14.5px/1 inherit;font-family:inherit;padding:12px 16px 12px 13px;border-radius:999px;box-shadow:0 8px 24px rgba(21,50,56,.28);transition:transform .15s,box-shadow .15s;}' +
    '.gpc-chat-launch:hover{transform:translateY(-2px);box-shadow:0 12px 28px rgba(21,50,56,.32);}' +
    '.gpc-chat-launch:focus-visible,.gpc-chat button:focus-visible,.gpc-chat a:focus-visible,.gpc-chat input:focus-visible{outline:3px solid ' + NAVY + ';outline-offset:2px;}' +
    '.gpc-chat-launch[aria-expanded="true"]{display:none;}' +
    '.gpc-chat-dot{position:absolute;top:2px;right:2px;width:11px;height:11px;border-radius:50%;background:#2e9d5b;box-shadow:0 0 0 2px #fff;}' +
    '.gpc-chat-teaser{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(max(16px,env(safe-area-inset-bottom)) + 62px);z-index:2147483000;max-width:250px;background:#fff;color:' + NAVY + ';border:1px solid ' + RULE + ';border-radius:14px 14px 4px 14px;padding:12px 34px 12px 14px;font:14px/1.45 inherit;font-family:inherit;box-shadow:0 8px 24px rgba(21,50,56,.18);cursor:pointer;animation:gpcChatIn .25s ease-out;}' +
    '.gpc-chat-teaser button{position:absolute;top:6px;right:6px;width:26px;height:26px;border:0;background:transparent;color:#7a746a;cursor:pointer;border-radius:50%;display:flex;align-items:center;justify-content:center;padding:0;}' +
    '.gpc-chat{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));z-index:2147483001;width:370px;max-width:calc(100vw - 32px);height:min(580px,calc(100vh - 32px));height:min(580px,calc(100dvh - 32px));display:flex;flex-direction:column;background:' + CREAM + ';border:1px solid ' + RULE + ';border-radius:16px;box-shadow:0 18px 48px rgba(21,50,56,.3);overflow:hidden;font-family:inherit;color:' + NAVY + ';animation:gpcChatIn .2s ease-out;}' +
    '.gpc-chat[hidden]{display:none;}' +
    '.gpc-chat-head{display:flex;align-items:center;gap:11px;padding:13px 12px 13px 15px;background:' + NAVY + ';color:' + CREAM + ';}' +
    '.gpc-chat-avatar{position:relative;flex:0 0 38px;width:38px;height:38px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;}' +
    '.gpc-chat-avatar .gpc-chat-dot{top:auto;bottom:0;right:0;box-shadow:0 0 0 2px ' + NAVY + ';}' +
    '.gpc-chat-title{font-weight:700;font-size:15px;line-height:1.2;margin:0;}' +
    '.gpc-chat-sub{font-size:12px;line-height:1.3;opacity:.85;margin:2px 0 0;}' +
    '.gpc-chat-badge{display:inline-block;font-size:10.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;background:' + GOLD + ';color:' + NAVY + ';border-radius:20px;padding:2px 7px;margin-right:6px;vertical-align:1px;}' +
    '.gpc-chat-x{margin-left:auto;width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:' + CREAM + ';cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;}' +
    '.gpc-chat-x:hover{background:rgba(255,255,255,.12);}' +
    '.gpc-chat-log{flex:1;overflow-y:auto;padding:16px 14px 8px;display:flex;flex-direction:column;gap:8px;overscroll-behavior:contain;}' +
    '.gpc-chat-msg{max-width:86%;padding:10px 13px;border-radius:14px;font-size:14.5px;line-height:1.5;white-space:pre-line;overflow-wrap:anywhere;margin:0;}' +
    '.gpc-chat-bot{align-self:flex-start;background:#fff;border:1px solid ' + RULE + ';border-bottom-left-radius:4px;}' +
    '.gpc-chat-me{align-self:flex-end;background:' + NAVY + ';color:' + CREAM + ';border-bottom-right-radius:4px;}' +
    '.gpc-chat-bot a{color:' + GOLD_DARK + ';font-weight:600;text-decoration:underline;text-underline-offset:2px;}' +
    '.gpc-chat-typing{align-self:flex-start;display:flex;gap:4px;padding:13px 14px;background:#fff;border:1px solid ' + RULE + ';border-radius:14px;border-bottom-left-radius:4px;}' +
    '.gpc-chat-typing span{width:7px;height:7px;border-radius:50%;background:#9a9387;animation:gpcChatDot 1.1s infinite ease-in-out;}' +
    '.gpc-chat-typing span:nth-child(2){animation-delay:.15s}.gpc-chat-typing span:nth-child(3){animation-delay:.3s}' +
    '.gpc-chat-chips{display:flex;flex-wrap:wrap;gap:7px;padding:2px 0 4px;}' +
    '.gpc-chat-chip{border:1px solid ' + GOLD_DARK + ';background:#fff;color:' + NAVY + ';font:600 13px/1.2 inherit;font-family:inherit;padding:8px 12px;border-radius:999px;cursor:pointer;min-height:36px;}' +
    '.gpc-chat-chip:hover{background:' + GOLD + ';border-color:' + GOLD + ';}' +
    '.gpc-chat-form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid ' + RULE + ';background:#fff;}' +
    '.gpc-chat-form input{flex:1;min-width:0;min-height:44px;border:1px solid ' + RULE + ';border-radius:999px;padding:0 15px;font-size:16px;font-family:inherit;color:' + NAVY + ';background:' + CREAM + ';}' +
    '.gpc-chat-send{flex:0 0 44px;width:44px;height:44px;border:0;border-radius:50%;background:' + GOLD + ';color:' + NAVY + ';cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;}' +
    '.gpc-chat-send:disabled{opacity:.5;cursor:default;}' +
    '.gpc-chat-foot{font-size:11px;line-height:1.4;color:#6f695f;text-align:center;padding:0 12px 9px;background:#fff;margin:0;}.gpc-chat-foot a{color:' + GOLD_DARK + ';}' +
    '.gpc-chat-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;}' +
    '@keyframes gpcChatIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}' +
    '@keyframes gpcChatDot{0%,80%,100%{opacity:.35;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}' +
    '@media (max-width:480px){.gpc-chat{right:8px;left:8px;bottom:8px;width:auto;max-width:none;height:calc(100vh - 16px);height:calc(100dvh - 16px);}.gpc-chat-launch-text{display:none;}.gpc-chat-launch{padding:13px;}}' +
    '@media (prefers-reduced-motion:reduce){.gpc-chat,.gpc-chat-teaser{animation:none}.gpc-chat-typing span{animation:none;opacity:.7}.gpc-chat-launch{transition:none}.gpc-chat-launch:hover{transform:none}}' +
    '@media print{.gpc-chat,.gpc-chat-launch,.gpc-chat-teaser{display:none!important}}';

  function el(tag, cls, attrs) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  // Renders one bubble's parts. Strings become text; {link} becomes an <a>
  // whose href comes from PAGES only.
  function renderParts(node, parts) {
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (part == null || part === '') continue;
      if (typeof part === 'string') { node.appendChild(document.createTextNode(part)); continue; }
      var page = PAGES[part.link];
      if (!page) continue;
      var a = document.createElement('a');
      a.href = page.href;
      a.textContent = part.text || page.text;
      node.appendChild(a);
    }
  }

  var ui = null;
  var ctx = { side: null, misses: 0 };
  var queue = (typeof Promise === 'function') ? Promise.resolve() : null;
  var reduced = false;

  function sideFromPath() {
    var p = (location.pathname || '').toLowerCase();
    if (p.indexOf('commercial') !== -1) return 'commercial';
    if (p.indexOf('residential') !== -1) return 'residential';
    return null;
  }

  function scrollDown() { ui.log.scrollTop = ui.log.scrollHeight; }

  function trimLog() {
    while (ui.log.children.length > 80) ui.log.removeChild(ui.log.firstChild);
  }

  function addUser(text) {
    clearChips();
    var p = el('p', 'gpc-chat-msg gpc-chat-me');
    p.textContent = text;
    ui.log.appendChild(p);
    trimLog();
    scrollDown();
  }

  function clearChips() {
    var old = ui.log.querySelectorAll('.gpc-chat-chips');
    for (var i = 0; i < old.length; i++) old[i].parentNode.removeChild(old[i]);
  }

  function addChips(labels) {
    if (!labels || !labels.length) return;
    var wrap = el('div', 'gpc-chat-chips', { role: 'group', 'aria-label': 'Suggested questions' });
    labels.forEach(function (label) {
      if (!CHIPS[label]) return;
      var b = el('button', 'gpc-chat-chip', { type: 'button' });
      b.textContent = label;
      b.addEventListener('click', function () { ask(label, true); });
      wrap.appendChild(b);
    });
    ui.log.appendChild(wrap);
    scrollDown();
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function typingDelay(bubble) {
    var len = 0;
    for (var i = 0; i < bubble.length; i++) len += typeof bubble[i] === 'string' ? bubble[i].length : (bubble[i].text || '').length + 8;
    return Math.min(1500, 450 + len * 9) * (reduced ? 0.5 : 1);
  }

  function showBubbles(bubbles, chips) {
    var chain = Promise.resolve();
    bubbles.forEach(function (bubble) {
      chain = chain.then(function () {
        var t = el('div', 'gpc-chat-typing', { 'aria-hidden': 'true' });
        t.appendChild(el('span')); t.appendChild(el('span')); t.appendChild(el('span'));
        ui.log.appendChild(t);
        scrollDown();
        return wait(typingDelay(bubble)).then(function () {
          if (t.parentNode) t.parentNode.removeChild(t);
          var p = el('p', 'gpc-chat-msg gpc-chat-bot');
          renderParts(p, bubble);
          ui.log.appendChild(p);
          trimLog();
          scrollDown();
        });
      });
    });
    return chain.then(function () { addChips(chips); });
  }

  function ask(text, fromChip) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!text) return;
    addUser(text);
    queue = queue.then(function () {
      var r;
      try { r = fromChip ? replyForChip(text, ctx) : reply(text, ctx); }
      catch (e) { r = { bubbles: [['Sorry, something went wrong on my end. ', L('contact'), '.']] }; }
      return Promise.resolve(r.bubbles).then(function (bubbles) {
        if (r.privateNote) bubbles = [r.privateNote].concat(bubbles);
        saveExchange(text, bubbles || [], r.topic);
        return showBubbles(bubbles || [], r.chips);
      });
    }).catch(function () {});
  }

  // -- Saving chats --------------------------------------------------------
  // Each exchange goes to /api/chat (functions/api/chat.js), which keeps it
  // 12 months for the business to read on admin.html. Only the text, the
  // time and the page path are sent: no name, cookie or device details.
  // One id per browser tab ties a conversation together across pages.

  var CONV_KEY = 'gpc_chat_conversation';
  var convId = null;
  function newId() {
    var c = window.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    if (!c || typeof c.getRandomValues !== 'function') return null;
    var b = c.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function conversationId() {
    if (convId) return convId;
    try { convId = sessionStorage.getItem(CONV_KEY); } catch (e) { convId = null; }
    if (!convId || !/^[0-9a-f-]{36}$/.test(convId)) {
      convId = newId();
      try { if (convId) sessionStorage.setItem(CONV_KEY, convId); } catch (e) {}
    }
    return convId;
  }
  // Bubbles to plain text, with each link's page in brackets so the saved
  // record shows where the visitor was sent.
  function bubblesToText(bubbles) {
    return bubbles.map(function (b) {
      return b.map(function (part) {
        if (part == null) return '';
        if (typeof part === 'string') return part;
        var page = PAGES[part.link];
        return page ? (part.text || page.text) + ' [' + page.href + ']' : '';
      }).join('');
    }).join('\n\n').slice(0, 2000);
  }
  function saveExchange(question, bubbles, topic) {
    var id = conversationId();
    if (!id || typeof fetch !== 'function') return;
    var body = JSON.stringify({
      conversationId: id,
      page: (location.pathname || '/').slice(0, 120),
      messages: [
        { role: 'visitor', text: question },
        { role: 'assistant', text: bubblesToText(bubbles), topic: topic || null }
      ]
    });
    try {
      fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body,
        credentials: 'omit', keepalive: true }).catch(function () {});
    } catch (e) {}
  }

  function build() {
    var style = el('style', null, { id: 'gpc-chat-style' });
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);

    var launch = el('button', 'gpc-chat-launch', {
      type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': 'gpc-chat-panel',
      'aria-label': 'Questions? Chat with our virtual assistant'
    });
    launch.innerHTML = '<span style="position:relative;display:flex;">' + CHAT_ICON + '</span><span class="gpc-chat-launch-text">Questions?</span>';
    document.body.appendChild(launch);
    ui = { launch: launch, panel: null, log: null, input: null, teaser: null, built: false };
    launch.addEventListener('click', openChat);
  }

  function buildPanel() {
    var panel = el('section', 'gpc-chat', { id: 'gpc-chat-panel', role: 'dialog', 'aria-labelledby': 'gpc-chat-title', hidden: '' });

    var head = el('div', 'gpc-chat-head');
    var avatar = el('span', 'gpc-chat-avatar', { 'aria-hidden': 'true' });
    avatar.innerHTML = LOGO + '<span class="gpc-chat-dot"></span>';
    var titles = el('div');
    var h = el('p', 'gpc-chat-title', { id: 'gpc-chat-title' });
    h.textContent = 'Gulf ProClean';
    var sub = el('p', 'gpc-chat-sub');
    var badge = el('span', 'gpc-chat-badge');
    badge.textContent = 'Virtual assistant';
    sub.appendChild(badge);
    sub.appendChild(document.createTextNode('Instant answers'));
    titles.appendChild(h); titles.appendChild(sub);
    var x = el('button', 'gpc-chat-x', { type: 'button', 'aria-label': 'Close chat' });
    x.innerHTML = CLOSE_ICON;
    x.addEventListener('click', closeChat);
    head.appendChild(avatar); head.appendChild(titles); head.appendChild(x);

    var log = el('div', 'gpc-chat-log', { role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions', tabindex: '0', 'aria-label': 'Chat messages' });

    var form = el('form', 'gpc-chat-form', { autocomplete: 'off', novalidate: '' });
    var label = el('label', 'gpc-chat-sr', { for: 'gpc-chat-input' });
    label.textContent = 'Type your question';
    var input = el('input', null, { id: 'gpc-chat-input', type: 'text', maxlength: '300', placeholder: 'Type your question\u2026',
      autocomplete: 'off', autocapitalize: 'sentences', spellcheck: 'true', enterkeyhint: 'send' });
    var send = el('button', 'gpc-chat-send', { type: 'submit', 'aria-label': 'Send' });
    send.innerHTML = SEND_ICON;
    send.disabled = true;
    input.addEventListener('input', function () { send.disabled = !input.value.trim(); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = input.value;
      input.value = '';
      send.disabled = true;
      ask(v, false);
    });
    form.appendChild(label); form.appendChild(input); form.appendChild(send);

    var foot = el('p', 'gpc-chat-foot');
    foot.appendChild(document.createTextNode('Chats are saved to help us improve our answers. '));
    var priv = document.createElement('a');
    priv.href = '/privacy.html#chat';
    priv.textContent = 'Privacy policy';
    foot.appendChild(priv);

    panel.appendChild(head); panel.appendChild(log); panel.appendChild(form); panel.appendChild(foot);
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); closeChat(); } });
    document.body.appendChild(panel);

    ui.panel = panel; ui.log = log; ui.input = input; ui.built = true;

    showBubbles([
      ['Hi! \ud83d\udc4b I\u2019m Gulf ProClean\u2019s virtual assistant. Ask me a quick question about our cleaning, pricing, service area or booking.'],
      ['For anything detailed, I\u2019ll point you to our team.']
    ], START_CHIPS);
  }

  // Plan comparisons show the same ballpark prices as the tier pages, from
  // the same pricing engine. Pages that don't already load it get it when the
  // chat first opens (same-origin script, allowed by the site's CSP).
  function loadPricing() {
    if (window.GPC_PRICING || document.querySelector('script[src$="pricing-model.js"]')) return;
    var sc = document.createElement('script');
    sc.src = '/pricing-model.js';
    sc.async = true;
    document.head.appendChild(sc);
  }

  function openChat() {
    hideTeaser(true);
    if (!ui.built) { ctx.side = sideFromPath(); buildPanel(); loadPricing(); }
    ui.panel.hidden = false;
    ui.launch.setAttribute('aria-expanded', 'true');
    // Don't pop the phone keyboard over the greeting on small screens.
    if (window.matchMedia && window.matchMedia('(min-width: 481px)').matches) ui.input.focus();
    else ui.panel.querySelector('.gpc-chat-x').focus();
  }

  function closeChat() {
    if (!ui.panel) return;
    ui.panel.hidden = true;
    ui.launch.setAttribute('aria-expanded', 'false');
    ui.launch.focus();
  }

  // A one-time nudge per visit. The flag is only "seen"; no chat text is kept.
  var TEASER_KEY = 'gpc_chat_teaser_seen';
  function teaserSeen() { try { return sessionStorage.getItem(TEASER_KEY) === '1'; } catch (e) { return true; } }
  function markTeaserSeen() { try { sessionStorage.setItem(TEASER_KEY, '1'); } catch (e) {} }
  function showTeaser() {
    if (!ui || ui.built || teaserSeen()) return;
    var t = el('div', 'gpc-chat-teaser', { role: 'status' });
    t.appendChild(document.createTextNode('Hi! Questions about pricing or booking? I can help.'));
    var x = el('button', null, { type: 'button', 'aria-label': 'Dismiss' });
    x.innerHTML = CLOSE_ICON;
    x.addEventListener('click', function (e) { e.stopPropagation(); hideTeaser(true); });
    t.appendChild(x);
    t.addEventListener('click', openChat);
    document.body.appendChild(t);
    ui.teaser = t;
    markTeaserSeen();
  }
  function hideTeaser(seen) {
    if (seen) markTeaserSeen();
    if (ui && ui.teaser && ui.teaser.parentNode) ui.teaser.parentNode.removeChild(ui.teaser);
    if (ui) ui.teaser = null;
  }

  function init() {
    if (document.getElementById('gpc-chat-style')) return;
    if (document.body && document.body.getAttribute('data-gpc-chat') === 'off') return;
    reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    build();
    setTimeout(showTeaser, 8000);
  }

  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  var api = { reply: reply, replyForChip: replyForChip, formatHours: formatHours, topics: TOPICS, pages: PAGES, chips: CHIPS,
    compareData: { items: TIER_ITEMS, audience: TIER_AUDIENCE, rangeProperties: RANGE_PROPERTIES } };
  if (typeof window !== 'undefined') window.GPC_CHAT = api;
  if (typeof globalThis !== 'undefined') globalThis.GPC_CHAT = api;
})();
