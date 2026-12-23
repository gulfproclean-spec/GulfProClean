// Checks the ready-to-read copy stored in each React page (see prerender.mjs)
// and the short page addresses the site now uses everywhere.
// Run: node test-prerender.mjs      (needs nothing installed)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, sourceHash, storedHash, storedMarkup, stripPrerender, inject, harden } from './prerender.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { passed++; return; }
  failed++;
  console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
};
const textOf = html => html
  .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&[a-z#0-9]+;/g, ' ')
  .replace(/\s+/g, ' ').trim();

// 1. Every React page carries a current copy of its own content.
for (const file of PAGES) {
  const html = read(file);
  const markup = storedMarkup(html);
  check(`${file} has a stored copy`, !!markup);
  if (!markup) continue;
  check(`${file} copy is current (run \`node prerender.mjs\` after editing the page, its JSX or pricing-model.js)`,
    storedHash(html) === sourceHash(file), `stored ${storedHash(html)}, sources ${sourceHash(file)}`);
  const text = textOf(markup);
  check(`${file} copy has exactly the page's headline(s)`, /<h1[\s>]/.test(markup));
  check(`${file} copy has real text`, text.split(' ').length >= 120, `${text.split(' ').length} words`);
  check(`${file} copy is not the loading or failure message`, !/Loading the page|could not load/.test(text));
  check(`${file} copy names the business`, /Gulf ProClean/i.test(text));
  check(`${file} copy has the footer links`, /href="careers"/.test(markup) && /href="contact"/.test(markup));
  check(`${file} copy has no .html links`, !/href="[^"]*\.html/.test(markup));
  check(`${file} copy shows no expired offer`, !/New customer offer|50%\s*OFF/i.test(text));
  check(`${file} copy has no made-up testimonial`, !/placeholder quote|swap for a real/i.test(text));
  // The quote form's own example in its phone box ("(850) 555-0123") is not a business number.
  check(`${file} copy has no phone number`, !/\(\d{3}\)\s*\d{3}-\d{4}|\b\d{3}-\d{3}-\d{4}\b|href="tel:/.test(markup.replace(/ placeholder="[^"]*"/g, '')));
  check(`${file} copy text boxes are read-only`, !/<(input|textarea)(?=[\s>])(?![^>]*\sreadonly)/.test(markup));
  check(`${file} keeps its page script after the copy`, html.indexOf('id="app-script"') > html.indexOf('<!--gpc-prerender:end-->'));
  check(`${file} has one root`, html.split('<div id="root">').length === 2);
  check(`${file} no longer ships the loading placeholder`, !html.includes('id="gpc-boot"'));
  // The copy sits inside the root and nowhere else, so React replaces all of it.
  const rootAt = html.indexOf('<div id="root">') + '<div id="root">'.length;
  check(`${file} copy starts the root`, html.startsWith('<!--gpc-prerender:start hash=', rootAt));
  check(`${file} root closes right after the copy`, html.slice(html.indexOf('<!--gpc-prerender:end-->') + 24).startsWith('</div>'));
}

// 2. The helpers that write the copy behave.
{
  const page = '<body>\n<div id="root"><div id="gpc-boot">Loading</div></div>\n<script>\nconst MODULES = ["a.jsx"];\n</script>\n</body>';
  const once = inject(page, '<p>hello</p>', 'a'.repeat(16));
  check('inject replaces the placeholder', once.includes('<div id="root"><!--gpc-prerender:start hash=aaaaaaaaaaaaaaaa--><p>hello</p><!--gpc-prerender:end--></div>'));
  const twice = inject(once, '<p>again</p>', 'b'.repeat(16));
  check('inject replaces an earlier copy', twice.includes('--><p>again</p><!--') && !twice.includes('hello'));
  check('strip removes the copy and nothing else', stripPrerender(twice) === stripPrerender(once) && stripPrerender(once).includes('<div id="root"></div>'));
  let threw = false;
  try { inject(page, 'x<!--gpc-prerender:end-->y', 'c'.repeat(16)); } catch { threw = true; }
  check('inject refuses markup that contains a marker', threw);
  check('harden marks text boxes read-only once', harden('<input type="text"><textarea></textarea><input readonly="">') ===
    '<input readonly="" type="text"><textarea readonly=""></textarea><input readonly="">');
}

// 3. Short addresses: the live site serves /residential, not /residential.html
//    (the .html form redirects). Everything a crawler reads must name the
//    address that actually answers.
const pageFiles = fs.readdirSync(root).filter(f => f.endsWith('.html'));
const names = pageFiles.map(f => f.slice(0, -5));
const linkRx = new RegExp(`(?:href|content)="(?:https://gulfproclean\\.com/|/)?(?:${names.join('|')})\\.html[?#"]`);
for (const f of [...pageFiles, 'gulfproclean-shared.jsx', 'residential-sections.jsx', 'commercial-sections.jsx', 'site-chrome.js', 'chat-assistant.js']) {
  const hit = read(f).match(linkRx);
  check(`${f} links to pages without .html`, !hit, hit ? hit[0] : '');
}
for (const f of pageFiles) {
  const m = read(f).match(/<link rel="canonical" href="([^"]+)"/);
  if (!m) continue;
  const want = 'https://gulfproclean.com/' + (f === 'index.html' ? '' : f.slice(0, -5));
  check(`${f} canonical is its own short address`, m[1] === want, m[1]);
  const og = read(f).match(/<meta property="og:url" content="([^"]+)"/);
  if (og) check(`${f} og:url matches its canonical`, og[1] === want, og[1]);
}

// 4. Sitemap: short addresses only, each a real public page with a matching
//    canonical; no app screens.
const sitemap = read('sitemap.xml');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
check('sitemap lists pages', locs.length >= 15, String(locs.length));
check('sitemap has no .html addresses', !locs.some(u => u.endsWith('.html')));
check('sitemap has no duplicates', new Set(locs).size === locs.length);
for (const u of locs) {
  const slug = u.replace('https://gulfproclean.com/', '');
  const file = slug === '' ? 'index.html' : slug + '.html';
  check(`sitemap ${u} is on this site`, u.startsWith('https://gulfproclean.com/') && !slug.includes('/'));
  check(`sitemap ${u} has a page file`, fs.existsSync(path.join(root, file)));
  if (!fs.existsSync(path.join(root, file))) continue;
  const m = read(file).match(/<link rel="canonical" href="([^"]+)"/);
  check(`sitemap ${u} matches that page's canonical`, !!m && m[1] === u, m ? m[1] : 'no canonical');
  check(`sitemap ${u} is not a noindex page`, !/<meta name="robots" content="[^"]*noindex/.test(read(file)));
}
for (const hidden of ['book', 'account', 'admin', 'employee', 'onboarding', 'delete-account', 'quote-helper', 'apply', 'vendors-bid', 'careers-job']) {
  check(`sitemap leaves out /${hidden}`, !locs.includes('https://gulfproclean.com/' + hidden));
}
for (const wanted of ['', 'residential', 'commercial', 'careers', 'careers-process', 'service-areas', 'contact']) {
  check(`sitemap includes /${wanted}`, locs.includes('https://gulfproclean.com/' + wanted));
}
check('llms.txt uses short addresses', !/gulfproclean\.com\/[a-z-]+\.html/.test(read('llms.txt')));

if (failed) { console.error(`\n${failed} check(s) failed, ${passed} passed`); process.exit(1); }
console.log(`prerender and addresses: all ${passed} checks passed`);
