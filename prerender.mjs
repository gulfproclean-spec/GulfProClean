// prerender.mjs — writes a ready-to-read copy of each React page into the page.
//
// WHY: residential.html, commercial.html and the nine section pages build
// their content in the browser (React + Babel). A reader that does not run
// scripts — most AI answer tools, link-preview bots, some search crawlers —
// used to get only "Loading the page…". This script runs each page the way a
// browser would, takes the finished markup and stores it inside
// <div id="root"> between two marker comments. Visitors with scripts see that
// copy for a moment, then React draws the live page over it exactly as before.
//
// RUN IT after any change to a file listed in SOURCES below or to a page's own
// script (test-prerender.mjs fails until you do):
//
//   npm install --no-save jsdom@24 react@18.3.1 react-dom@18.3.1 @babel/standalone@7.28.6
//   node prerender.mjs
//
// --no-save matters: these are tools for this script only. They must not go
// into package.json, because Cloudflare installs package.json on every deploy.
//
// `node prerender.mjs --check` re-renders and reports pages whose stored copy
// differs, without writing anything.
//
// The stored copy uses the built-in default copy and prices (the same ones a
// page shows when /api/content and /api/pricing can't be reached). If page
// copy or tier pricing is ever changed from admin.html, the stored copy will
// not follow until the defaults in the code are updated and this is re-run.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://gulfproclean.com';

export const PAGES = [
  'residential.html', 'residential-tiers.html', 'residential-plans.html',
  'residential-addons.html', 'residential-quote.html', 'residential-home-os.html',
  'commercial.html', 'commercial-tiers.html', 'commercial-plans.html',
  'commercial-addons.html', 'commercial-quote.html',
];

// Files every page's markup can depend on, besides the page's own script and
// the JSX modules it names. A change to any of them marks the copy as stale.
export const SOURCES = ['ds-base.js', 'social-links.js', 'pricing-model.js'];

export const START = '<!--gpc-prerender:start';
export const END = '<!--gpc-prerender:end-->';
const ROOT_OPEN = '<div id="root">';

// The part of a page file the stored copy is rendered from: everything except
// the stored copy itself.
export function stripPrerender(html) {
  const a = html.indexOf(START);
  if (a === -1) return html;
  const b = html.indexOf(END, a);
  if (b === -1) throw new Error('prerender start marker without an end marker');
  return html.slice(0, a) + html.slice(b + END.length);
}

export function pageModules(html) {
  const m = html.match(/const MODULES = (\[[^\]]*\]);/);
  if (!m) throw new Error('page has no MODULES list');
  return JSON.parse(m[1]);
}

// One fingerprint per page over everything its markup is built from.
export function sourceHash(file, read = f => fs.readFileSync(path.join(ROOT, f), 'utf8')) {
  const page = stripPrerender(read(file));
  const h = crypto.createHash('sha256');
  for (const f of [...SOURCES, ...pageModules(page)]) h.update(f + '\0' + read(f) + '\0');
  h.update(file + '\0' + page);
  return h.digest('hex').slice(0, 16);
}

export function storedHash(html) {
  const m = html.match(/<!--gpc-prerender:start hash=([0-9a-f]{16})-->/);
  return m ? m[1] : null;
}

export function storedMarkup(html) {
  const a = html.indexOf(START);
  if (a === -1) return null;
  const from = html.indexOf('-->', a) + 3;
  const b = html.indexOf(END, from);
  return b === -1 ? null : html.slice(from, b);
}

// Puts the rendered markup inside <div id="root">, replacing an earlier copy
// or the old loading placeholder.
export function inject(html, markup, hash) {
  const clean = stripPrerender(html);
  const open = clean.indexOf(ROOT_OPEN);
  if (open === -1) throw new Error('page has no <div id="root">');
  const bodyStart = open + ROOT_OPEN.length;
  // Before the first run the root holds the loading placeholder, a single
  // <div id="gpc-boot">…</div> followed by the root's closing tag.
  const scriptAt = clean.indexOf('<script>', bodyStart);
  const close = clean.lastIndexOf('</div>', scriptAt);
  if (scriptAt === -1 || close < bodyStart) throw new Error('could not find the end of <div id="root">');
  if (markup.includes(START) || markup.includes(END)) throw new Error('rendered markup contains a prerender marker');
  return clean.slice(0, bodyStart) + `${START} hash=${hash}-->` + markup + END + clean.slice(close);
}

async function render(file, { overCopy = false } = {}) {
  const require = createRequire(import.meta.url);
  let JSDOM, ResourceLoader, VirtualConsole;
  try {
    ({ JSDOM, ResourceLoader, VirtualConsole } = require('jsdom'));
  } catch {
    throw new Error('jsdom is not installed. Run:\n  npm install --no-save jsdom@24 react@18.3.1 react-dom@18.3.1 @babel/standalone@7.28.6');
  }
  const pkgFile = (pkg, rel) => path.join(path.dirname(require.resolve(pkg + '/package.json')), rel);
  const LIBS = {
    'https://unpkg.com/react@18.3.1/umd/react.production.min.js': pkgFile('react', 'umd/react.production.min.js'),
    'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js': pkgFile('react-dom', 'umd/react-dom.production.min.js'),
    'https://unpkg.com/@babel/standalone@7.28.6/babel.min.js': pkgFile('@babel/standalone', 'babel.min.js'),
  };
  // The copy must come from the very library builds the pages load: each
  // local file has to match the integrity value in the page's own script tag.
  const pageSrc = fs.readFileSync(path.join(ROOT, file), 'utf8');
  for (const [url, p] of Object.entries(LIBS)) {
    const lead = '<script src="' + url + '" integrity="';
    const at = pageSrc.indexOf(lead);
    if (at === -1) throw new Error(`${file}: no script tag with an integrity value for ${url}`);
    const want = pageSrc.slice(at + lead.length, pageSrc.indexOf('"', at + lead.length));
    const got = 'sha384-' + crypto.createHash('sha384').update(fs.readFileSync(p)).digest('base64');
    if (got !== want) throw new Error(`${p} is not the build ${file} loads (integrity differs). Install the versions named at the top of prerender.mjs.`);
  }

  const localFile = (pathname) => {
    const rel = decodeURIComponent(pathname).replace(/^\/+/, '');
    const abs = path.resolve(ROOT, rel);
    if (abs !== ROOT && !abs.startsWith(ROOT + path.sep)) return null;
    return fs.existsSync(abs) && fs.statSync(abs).isFile() ? abs : null;
  };

  class Loader extends ResourceLoader {
    fetch(url) {
      if (LIBS[url]) return Promise.resolve(fs.readFileSync(LIBS[url]));
      const u = new URL(url);
      // The chat button draws itself outside #root; analytics and fonts add
      // nothing to the markup. None of them is needed for the copy.
      if (u.origin !== ORIGIN || u.pathname === '/chat-assistant.js') return Promise.resolve(Buffer.from(''));
      const abs = localFile(u.pathname);
      return abs ? Promise.resolve(fs.readFileSync(abs)) : Promise.reject(new Error('not found: ' + url));
    }
  }

  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errors.push(String(e && (e.detail || e.message) || e)));
  virtualConsole.on('error', (...a) => errors.push(a.map(String).join(' ')));

  // overCopy: start from the page exactly as stored, copy included, the way a
  // visitor's browser does, to prove React still draws the same page over it.
  const stored = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const html = overCopy ? stored : stripPrerender(stored);
  const dom = new JSDOM(html, {
    url: `${ORIGIN}/${file.replace(/\.html$/, '')}`,
    runScripts: 'dangerously',
    resources: new Loader(),
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      // Page copy and prices come from the built-in defaults: /api/* answers
      // 404 here, exactly as on `node serve.js`.
      window.fetch = (input) => {
        const u = new URL(String(input), window.location.href);
        const abs = u.origin === ORIGIN && !u.pathname.startsWith('/api/') ? localFile(u.pathname) : null;
        if (!abs) return Promise.resolve({ ok: false, status: 404, json: async () => null, text: async () => '' });
        const body = fs.readFileSync(abs, 'utf8');
        return Promise.resolve({ ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) });
      };
      // Sections fade in as they scroll into view. The stored copy has every
      // section already visible.
      window.IntersectionObserver = class {
        constructor(cb) { this.cb = cb; }
        observe(el) { window.setTimeout(() => this.cb([{ isIntersecting: true, target: el }], this), 0); }
        unobserve() {}
        disconnect() {}
      };
      window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
      window.scrollTo = () => {};
    },
  });

  const { window } = dom;
  const root = () => window.document.getElementById('root');
  const deadline = Date.now() + 60000;
  let last = null, stable = 0;
  // Wait until React has replaced the placeholder and the markup has stopped
  // changing (data hooks and fade-ins settle within a few ticks).
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 150));
    if (errors.length) break;
    const cur = root().innerHTML;
    // React marks the container it has mounted into; until then the root
    // holds the placeholder or the stored copy, not a fresh render.
    const mounted = Object.keys(root()).some(k => k.startsWith('__reactContainer'));
    if (!mounted || window.document.getElementById('gpc-boot') || !cur) continue;
    stable = cur === last ? stable + 1 : 0;
    last = cur;
    if (stable >= 6) break;
  }
  const markup = root().innerHTML;
  const text = root().textContent || '';
  window.close();
  if (errors.length) throw new Error(`${file}: page script reported an error:\n  ${errors.join('\n  ')}`);
  if (stable < 6) throw new Error(`${file}: the page did not finish rendering`);
  if (/could not load|Loading the page/.test(text)) throw new Error(`${file}: rendered the failure or loading message`);
  if (!/<h1[\s>]/.test(markup)) throw new Error(`${file}: rendered markup has no <h1>`);
  return harden(markup);
}

// Text boxes in the stored copy are read-only: for the moment before React
// takes over, nothing a visitor types there could be kept.
export function harden(markup) {
  return markup.replace(/<(input|textarea)(?=[\s>])(?![^>]*\sreadonly)/g, '<$1 readonly=""');
}

async function main() {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const file of PAGES) {
    const abs = path.join(ROOT, file);
    const before = fs.readFileSync(abs, 'utf8');
    const markup = await render(file);
    // Fingerprint the page as it will be stored (root emptied of everything
    // but the copy), so the first run and every later run agree.
    const shell = stripPrerender(inject(before, '', '0'.repeat(16)));
    const read = f => (f === file ? shell : fs.readFileSync(path.join(ROOT, f), 'utf8'));
    const after = inject(before, markup, sourceHash(file, read));
    if (after === before) {
      if (check && (await render(file, { overCopy: true })) !== markup) {
        throw new Error(`${file}: React drew a different page over the stored copy`);
      }
      console.log(`unchanged  ${file}`);
      continue;
    }
    stale++;
    if (check) { console.log(`STALE      ${file}`); continue; }
    fs.writeFileSync(abs, after);
    console.log(`written    ${file}  (${markup.length} bytes of markup)`);
  }
  if (check && stale) { console.error(`${stale} page(s) need \`node prerender.mjs\``); process.exit(1); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error(e.message || e); process.exit(1); });
}
