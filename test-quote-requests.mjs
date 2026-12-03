// Validation for the public "Get My Free Quote" form
// (functions/api/quote-requests.js).
//
//   node test-quote-requests.mjs
import { validateQuoteRequest, cleanLine, QUOTE_SERVICES } from './functions/_lib/quote-request.js';

let failures = 0;
function check(name, cond) { if (!cond) { failures++; console.error('FAIL', name); } }

const good = { side: 'residential', name: 'Pat Lee', email: 'pat@example.com', phone: '(850) 555-0123', address: '12 Gulf Blvd, Destin', service: 'Deep cleaning', page: '/residential-quote' };
const ok = validateQuoteRequest(good);
check('good request passes', ok.value && ok.value.name === 'Pat Lee' && ok.value.side === 'residential');

for (const k of ['name', 'email', 'phone', 'address']) {
  check('missing ' + k + ' fails', !!validateQuoteRequest({ ...good, [k]: '' }).error);
}
const noService = validateQuoteRequest({ ...good, service: '' });
check('missing service passes as Not given', noService.value && noService.value.service === 'Not given');
check('bad email fails', !!validateQuoteRequest({ ...good, email: 'pat@' }).error);
check('short phone fails', !!validateQuoteRequest({ ...good, phone: '555-0123' }).error);
check('letters in phone fail', !!validateQuoteRequest({ ...good, phone: 'call 8505550123' }).error);
check('unknown side fails', !!validateQuoteRequest({ ...good, side: 'other' }).error);
check('service from the other side fails', !!validateQuoteRequest({ ...good, service: 'Office' }).error);
check('commercial service passes', !!validateQuoteRequest({ ...good, side: 'commercial', service: QUOTE_SERVICES.commercial[0] }).value);
check('non-string fields fail', !!validateQuoteRequest({ ...good, name: { $ne: 1 } }).error);
check('no body fails', !!validateQuoteRequest(null).error);

// Header-safe: no line breaks or control characters survive.
const injected = validateQuoteRequest({ ...good, name: 'Pat\r\nBcc: x@evil.test', email: 'pat@example.com\r\nBcc: x@evil.test' });
check('CRLF in email is rejected', !!injected.error);
const cleaned = cleanLine('Pat\r\nBcc:\u2028 x\u0000', 120);
check('cleanLine strips control characters', !/[\r\n\u0000\u2028]/.test(cleaned));
check('cleanLine caps length', cleanLine('a'.repeat(500), 120).length === 120);

if (failures) { console.error(failures + ' failure(s)'); process.exit(1); }
console.log('quote request validation: all checks passed');
