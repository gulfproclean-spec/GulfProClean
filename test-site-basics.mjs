// Static checks on the public pages, added Dec 6 2026 with the site icon,
// share tags, standing quote bar and analytics events:
//   - every page links the site icon, and the icon files exist;
//   - the web app manifests point at icon files that exist;
//   - the sitemap lists only real, public pages (and not the booking page);
//   - every page with a share image also has the large-image card tag, and
//     every share image and canonical points at a real file;
//   - the business data blocks are valid JSON with a logo that exists;
//   - the standing free-quote bar reads the same in all four places it lives;
//   - analytics events carry only the allowed, non-personal parameters.
//
//   node test-site-basics.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { isPrivatePath } from './functions/_middleware.js';

const root = new URL('./', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const has = (f) => existsSync(new URL(f, root));
let checks = 0, fails = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL', msg); } };

const pages = readdirSync(root).filter(f => f.endsWith('.html'));
ok(pages.length >= 25, 'expected the site pages in the repo root');

// 1. Site icon.
for (const f of ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png']) {
  ok(has(f), f + ' is missing');
  ok(isPrivatePath('/' + f) === false, '/' + f + ' would be blocked as a private file');
}
for (const p of pages) {
  const s = read(p);
  ok(/<link rel="icon" href="\/favicon\.ico" sizes="any" \/>/.test(s), p + ': no favicon.ico link');
  ok(/<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml" \/>/.test(s), p + ': no favicon.svg link');
  const touch = /<link rel="apple-touch-icon" href="([^"]+)"/.exec(s);
  ok(!!touch, p + ': no apple-touch-icon link');
  if (touch) ok(has(touch[1].replace(/^\//, '')), p + ': apple-touch-icon file missing: ' + touch[1]);
}

// 2. Web app manifests.
for (const m of ['customer.webmanifest', 'crew.webmanifest']) {
  const man = JSON.parse(read(m));
  ok(Array.isArray(man.icons) && man.icons.length > 0, m + ': no icons');
  for (const icon of man.icons || []) {
    ok(has(icon.src), m + ': icon file missing: ' + icon.src);
    ok(isPrivatePath('/' + icon.src) === false, m + ': icon would be blocked: ' + icon.src);
  }
}

// 3. Sitemap.
const locs = [...read('sitemap.xml').matchAll(/<loc>https:\/\/gulfproclean\.com\/([^<]*)<\/loc>/g)].map(m => m[1]);
ok(locs.length >= 15, 'sitemap looks empty');
ok(new Set(locs).size === locs.length, 'sitemap lists a page twice');
for (const l of locs) {
  const f = l === '' ? 'index.html' : l;
  ok(has(f), 'sitemap lists a page that does not exist: ' + l);
  ok(isPrivatePath('/' + l) === false, 'sitemap lists a private path: ' + l);
  if (has(f)) ok(!/name="robots" content="[^"]*noindex/.test(read(f)), 'sitemap lists a noindex page: ' + l);
}
ok(!locs.includes('book.html'), 'the booking page should not be in the sitemap');
for (const l of ['', 'residential.html', 'commercial.html', 'service-areas.html', 'contact.html', 'careers.html']) ok(locs.includes(l), 'sitemap is missing ' + (l || 'the home page'));

// 4. Share tags, canonical, business data.
for (const p of pages) {
  const s = read(p);
  const img = /<meta property="og:image" content="https:\/\/gulfproclean\.com\/([^"]+)"/.exec(s);
  if (img) {
    ok(has(img[1]), p + ': share image missing: ' + img[1]);
    ok(/<meta name="twitter:card" content="summary_large_image" \/>/.test(s), p + ': share image without the large-image card tag');
    for (const k of ['og:title', 'og:description', 'og:url']) ok(new RegExp(`<meta property="${k}" content="[^"]+"`).test(s), p + ': missing ' + k);
  }
  const can = /<link rel="canonical" href="https:\/\/gulfproclean\.com\/([^"]*)"/.exec(s);
  if (can) ok(can[1] === '' ? p === 'index.html' : can[1] === p, p + ': canonical points at another page: ' + can[1]);
  for (const m of s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let d = null;
    try { d = JSON.parse(m[1]); } catch (e) { ok(false, p + ': business data is not valid JSON'); }
    if (d && d['@type'] === 'LocalBusiness') {
      ok(typeof d.logo === 'string' && has(d.logo.replace('https://gulfproclean.com/', '')), p + ': business logo missing');
      ok(typeof d.image === 'string' && has(d.image.replace('https://gulfproclean.com/', '')), p + ': business image missing');
    }
  }
  ok((s.match(/<title>/g) || []).length === 1, p + ': needs exactly one title');
}
for (const p of pages.filter(f => /^(residential|commercial)-(tiers|plans|addons|quote)\.html$/.test(f))) {
  ok(/<title>[^<]*NW Florida \| Gulf ProClean<\/title>/.test(read(p)), p + ': title should name the region');
}

// 5. The standing free-quote bar reads the same everywhere.
const BAR = ['Free quote · No account needed', 'Get your exact price online in under a minute.', 'No obligation to book.'];
for (const f of ['gulfproclean-shared.jsx', 'site-chrome.js', 'index.html', 'contact.html']) {
  const s = read(f);
  for (const line of BAR) ok(s.includes(line), f + ': free-quote bar wording differs: "' + line + '"');
  ok(s.includes('gpc-quote-bar'), f + ': free-quote bar missing');
  ok(s.includes('2026-12-08T06:00:00Z'), f + ': offer end date missing');
}

// 6. Analytics events: allowed names and parameters only.
const EVENTS = { quote_requested: ['side'], quote_price_shown: ['side'], booking_started: ['side', 'tier', 'booking'], payment_started: [], booking_paid: [], contact_sent: ['form'] };
const seen = new Set();
for (const f of ['gulfproclean-shared.jsx', 'residential-sections.jsx', 'commercial-sections.jsx', 'book.html', 'contact.html']) {
  const s = read(f);
  const calls = [...s.matchAll(/(?:gpcTrack|useTrackOnce)\(\s*["']([a-z_]+)["']\s*(?:,[^{)]*)?(\{[^}]*\})?\s*\)/g),
                 ...s.matchAll(/gtag\(\s*'event'\s*,\s*'([a-z_]+)'\s*,\s*(\{[^}]*\})\s*\)/g)];
  for (const c of calls) {
    const name = c[1], params = c[2] || '{}';
    if (name === 'social_profile_click') continue;
    ok(name in EVENTS, f + ': unknown analytics event ' + name);
    seen.add(name);
    // "key: value" or a shorthand "key"; only the key is checked.
    const keys = params.slice(1, -1).split(',').map(part => (part.includes(':') ? part.split(':')[0] : part).trim()).filter(Boolean);
    for (const k of keys) ok((EVENTS[name] || []).includes(k), `${f}: event ${name} sends "${k}", which is not on the allowed list`);
  }
}
for (const name of Object.keys(EVENTS)) ok(seen.has(name), 'analytics event not sent anywhere: ' + name);

console.log(fails ? `${fails} of ${checks} checks failed` : `site basics: all ${checks} checks passed`);
process.exit(fails ? 1 : 0);
