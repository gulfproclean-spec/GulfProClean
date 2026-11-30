// custom-quote.js: what the calculator or quote helper saves comes back
// checked, and becomes the plain-text message the contact form opens with.
let fail = 0;
const store = {};
globalThis.sessionStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; },
};
await import('./custom-quote.js');
const CQ = globalThis.GPC_CUSTOM_QUOTE;
const check = (ok, msg) => { if (!ok) { fail++; console.log('FAIL ' + msg); } };

CQ.save({ sqft: 8000, propertyType: 'Standard office', visitsPerWeek: 2, tier: 'Preferred', plan: 'Monthly plan, no contract',
  restrooms: 3, offices: 6, entrances: 2, firstName: 'Pat', lastName: 'Lee', phone: '850-555-0100',
  address: '1 Main St, Fort Walton Beach, FL 32548', notes: 'Night cleaning', startPerVisit: 819.2, startMonthly: 7099.73 });
const d = CQ.read();
check(d && d.sqft === 8000 && d.tier === 'Preferred' && d.firstName === 'Pat', 'saved draft reads back');
const m = CQ.toMessage(d);
for (const want of ['Custom quote request (site over 5,000 sq ft)', 'Square feet: 8,000', 'Business type: Standard office',
  'Visits a week: 2', 'Tier: Preferred', 'Billing plan: Monthly plan, no contract', 'Restrooms: 3, Offices: 6, Entrances: 2',
  'Address: 1 Main St', 'about $819 a visit (about $7,100 a month)', 'Notes: Night cleaning']) {
  check(m.includes(want), 'message has: ' + want);
}
check(!m.includes('Break rooms'), 'fields left blank are left out');

// Anything not on the allowed lists, or out of range, is dropped.
const bad = CQ.sanitize({ sqft: 9000, propertyType: '<img src=x onerror=alert(1)>', tier: 'Platinum', visitsPerWeek: 99,
  restrooms: -1, notes: 'a\u0000b' + 'x'.repeat(3000) });
check(bad.propertyType === '' && bad.tier === '' && bad.visitsPerWeek === null && bad.restrooms === null, 'bad values dropped');
check(bad.notes.length === 2000 && !bad.notes.includes('\u0000'), 'notes trimmed and cleaned');
check(CQ.sanitize({ propertyType: 'Medical' }) === null && CQ.sanitize('x') === null, 'no square feet means no draft');

// An old draft is ignored; clear removes it.
store[CQ.KEY] = JSON.stringify({ sqft: 7000, savedAt: Date.now() - 3 * 60 * 60 * 1000 });
check(CQ.read() === null, 'draft older than 2 hours ignored');
CQ.save({ sqft: 7000 }); CQ.clear();
check(CQ.read() === null, 'clear removes the draft');
store[CQ.KEY] = '{not json';
check(CQ.read() === null, 'broken draft ignored');

console.log(fail ? `${fail} failure(s)` : 'custom quote prefill: all checks pass');
process.exit(fail ? 1 : 0);
