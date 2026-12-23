// Quick quote form: one form for homes and businesses, every field required,
// and both calculators show the plan and first-visit discounts.
import fs from 'fs';
import assert from 'assert';

const shared = fs.readFileSync(new URL('./gulfproclean-shared.jsx', import.meta.url), 'utf8');
const res = fs.readFileSync(new URL('./residential-sections.jsx', import.meta.url), 'utf8');
const com = fs.readFileSync(new URL('./commercial-sections.jsx', import.meta.url), 'utf8');

// Pull quoteFormErrors out of the shared JSX (it's plain JS).
const start = shared.indexOf('const QUOTE_EMAIL_RE');
const end = shared.indexOf('class PageErrorBoundary');
const quoteFormErrors = new Function(shared.slice(start, end) + '\nreturn quoteFormErrors;')();

const good = { side: 'residential', name: 'Jane Doe', phone: '(850) 555-0123', email: 'jane@example.com', address: '12 Gulf Blvd, Destin', service: 'Deep cleaning' };
assert.deepStrictEqual(quoteFormErrors(good, 'quote'), {});
const empty = quoteFormErrors({ side: '', name: '', phone: '', email: '', address: '' }, 'quote');
for (const k of ['side', 'name', 'phone', 'email', 'address']) assert.ok(empty[k], 'missing message for ' + k);
// No Service question on the form: the calculator asks about the property.
assert.ok(!('service' in empty));
assert.ok(!shared.includes('Choose a service'));
assert.strictEqual(empty.name, 'This field is required.');
assert.match(quoteFormErrors({ ...good, email: 'nope' }, 'quote').email, /valid email/);
assert.match(quoteFormErrors({ ...good, phone: '555' }, 'quote').phone, /valid phone/);
assert.deepStrictEqual(Object.keys(quoteFormErrors({ email: '' }, 'login', '')).sort(), ['email', 'password']);

// One form with a Residential / Commercial choice.
assert.ok(shared.includes('Type of property'));
assert.ok(shared.includes('chosenSide !== quoteSide'), 'the other side opens its own calculator');
// The submit button is never greyed out for empty fields (it explains instead).
assert.ok(shared.includes('disabled={busy}'));
assert.ok(shared.includes('All fields are required.'));

// The calculators: no "Property use / Home" picker, a side switch instead.
assert.ok(!res.includes('>Property use<'));
assert.ok(res.includes('<QuoteSideSwitch current="residential" />'));
assert.ok(com.includes('<QuoteSideSwitch current="commercial" />'));
for (const [name, src] of [['residential', res], ['commercial', com]]) {
  assert.ok(!src.includes('alert('), name + ' uses inline messages, not alert()');
  assert.ok(src.includes('Recurring plan discount'), name + ' shows the plan discount');
  assert.ok(src.includes('New customer: 50% off your first visit'), name + ' shows the first-visit discount');
  assert.ok(src.includes('All fields are required except Unit and Notes'), name);
}

// Every "Get My Free Quote" offer button goes straight to the quick quote.
for (const f of ['index.html', 'contact.html', 'account.html', 'book.html', 'site-chrome.js']) {
  const s = fs.readFileSync(new URL('./' + f, import.meta.url), 'utf8');
  assert.ok(!s.includes('href="index.html#get-started">Get My Free Quote'), f);
}
// Never a blank page: the page's own content is already in the file as a
// ready-to-read copy (written by prerender.mjs; test-prerender.mjs checks it)
// until the page draws, an error boundary if drawing fails, and a time limit
// on the sign-in check.
for (const f of fs.readdirSync(new URL('.', import.meta.url)).filter(n => n.endsWith('.html'))) {
  const s = fs.readFileSync(new URL('./' + f, import.meta.url), 'utf8');
  if (!s.includes('const MODULES = [')) continue;
  assert.ok(s.includes('<div id="root"><!--gpc-prerender:start hash='), f + ' carries a ready-to-read copy of the page');
  assert.ok(s.includes('<PageErrorBoundary>'), f + ' wraps the page in the error boundary');
  assert.ok(s.includes("fetch(p + '?v="), f + ' cache-busts the JSX modules');
  assert.ok(/pricing-model\.js\?v=/.test(s), f + ' cache-busts pricing-model.js');
}
assert.ok(shared.includes('class PageErrorBoundary'));
assert.ok(shared.includes('setTimeout(() => finish(false), 5000)'));
console.log('quick quote: ok');
