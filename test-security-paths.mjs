// Path checks for the local dev server (serve.js) and for the live site's
// private-file block (functions/_middleware.js).
//
//   node test-security-paths.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { isPrivatePath } from './functions/_middleware.js';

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

if (failures) { console.error(failures + ' failure(s)'); process.exit(1); }
console.log('All security path checks passed.');
