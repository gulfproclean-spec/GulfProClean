// Path checks for the local dev server (serve.js) and for the live site's
// private-file block (functions/_middleware.js).
//
//   node test-security-paths.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { isPrivatePath, checkApiWrite, withApiHeaders } from './functions/_middleware.js';
import { isHoneypotTripped } from './functions/_lib/bot-guard.js';

const require = createRequire(import.meta.url);
const { resolveRequestPath } = require('./serve.js');
const root = path.dirname(require.resolve('./serve.js'));

let failures = 0;
function check(name, cond) { if (!cond) { failures++; console.error('FAIL', name); } }

// serve.js: traversal attempts are refused.
for (const url of [
  '/../package.json', '/../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd',
  '/..%2f..%2fetc%2fpasswd', '/%2e%2e%2f%2e%2e%2fetc%2fpasswd', '/..%5c..%5cetc%5cpasswd',
  '/assets/../../outside.txt',
]) {
  check('serve.js refuses ' + url, resolveRequestPath(url).status === 403);
}
check('serve.js 400 on null byte', resolveRequestPath('/index.html%00.png').status === 400);
check('serve.js 400 on malformed encoding', resolveRequestPath('/%E0%A4%A').status === 400);

// serve.js: normal pages still resolve inside the site folder.
const home = resolveRequestPath('/');
check('serve.js / is index.html', home.filePath === path.join(root, 'index.html'));
const contact = resolveRequestPath('/contact.html?x=1#top');
check('serve.js strips query and hash', contact.filePath === path.join(root, 'contact.html'));
const spaced = resolveRequestPath('/assets/my%20photo.png');
check('serve.js decodes normal names', spaced.filePath === path.join(root, 'assets', 'my photo.png'));

// Live site: repo files are hidden, real pages are not.
for (const p of [
  '/serve.js', '/README.md', '/readme.md', '/STORE-SUBMISSION.md', '/package.json',
  '/package-lock.json', '/wrangler.jsonc', '/.gitignore', '/.claude/launch.json',
  '/migrations/001_init.sql', '/test-schema.sql', '/test-pricing-parity.mjs',
  '/docs/client-acquisition-plan.md', '/marketing/step-2-social-profiles.md',
  '/apps/README.md', '/apps/crew/www/index.html', '/functions/_middleware.js',
  '/%2e%2egitignore', '/%2Egitignore', '/Migrations/001_init.sql', '//migrations/001_init.sql',
  '/%E0%A4%A', '/.env', '/.git/config',
]) {
  check('private: ' + p, isPrivatePath(p) === true);
}
for (const p of [
  '/', '/index.html', '/contact.html', '/book.html', '/admin.html', '/account.html',
  '/site-chrome.js', '/pricing-model.js', '/gulfproclean-shared.jsx', '/site-pages.css',
  '/assets/logo.png', '/robots.txt', '/sitemap.xml', '/llms.txt', '/crew.webmanifest',
  '/_ds/classical-42263bcd-1a1c-4bf4-805e-a1d8aac93819/_ds_bundle.js',
  '/api/contact', '/api/content/home', '/api/pricing/residential', '/.well-known/security.txt',
]) {
  check('public: ' + p, isPrivatePath(p) === false);
}

// API writes: only from this site's pages and from real browsers.
const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
function write(pathname, { method = 'POST', ua = BROWSER, origin } = {}) {
  const headers = { 'user-agent': ua };
  if (origin) headers.origin = origin;
  const url = new URL('https://gulfproclean.com' + pathname);
  return checkApiWrite(new Request(url, { method, headers, body: method === 'GET' ? undefined : '{}' }), url, ua);
}
check('api: same-site post allowed', write('/api/contact', { origin: 'https://gulfproclean.com' }) === null);
check('api: post without origin allowed', write('/api/quote-requests') === null);
check('api: pages.dev origin allowed', write('/api/content/home', { method: 'PUT', origin: 'https://preview-test.gulfproclean.pages.dev' }) === null);
check('api: other site refused', write('/api/contact', { origin: 'https://evil.example' })?.status === 403);
check('api: bad origin refused', write('/api/contact', { origin: 'null' })?.status === 403);
check('api: curl refused', write('/api/contact', { ua: 'curl/8.4.0' })?.status === 403);
check('api: no user-agent refused', write('/api/auth/signup', { ua: '' })?.status === 403);
check('api: headless refused', write('/api/chat', { ua: 'Mozilla/5.0 HeadlessChrome/120.0' })?.status === 403);
check('api: stripe webhook untouched', write('/api/stripe/webhook', { ua: 'Stripe/1.0 (+https://stripe.com/docs/webhooks)' }) === null);
check('api: phone assistant untouched', write('/api/voice/lead', { ua: 'axios/1.6' }) === null);
check('api: cron untouched', write('/api/cron/renewal-reminders', { ua: 'curl/8.4.0' }) === null);
check('api: reads untouched', write('/api/content/home', { method: 'GET', ua: 'curl/8.4.0' }) === null);

const signedIn = withApiHeaders(
  new Request('https://gulfproclean.com/api/auth/me', { headers: { cookie: 'session=x' } }),
  new URL('https://gulfproclean.com/api/auth/me'), new Response('{}'));
check('api: signed-in answer not cached', signedIn.headers.get('Cache-Control') === 'no-store');
check('api: nosniff set', signedIn.headers.get('X-Content-Type-Options') === 'nosniff');

// Spam trap on the public forms.
check('honeypot: empty passes', !isHoneypotTripped({ name: 'Pat', hp_field: '' }));
check('honeypot: missing passes', !isHoneypotTripped({ name: 'Pat' }));
check('honeypot: filled is a bot', isHoneypotTripped({ name: 'Pat', hp_field: 'http://spam.example' }));

if (failures) { console.error(failures + ' failure(s)'); process.exit(1); }
console.log('All security path checks passed.');
