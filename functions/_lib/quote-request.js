// Validation for the public "Get My Free Quote" form, used by
// functions/api/quote-requests.js and test-quote-requests.mjs.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const QUOTE_SERVICES = {
  residential: ['Standard cleaning', 'Deep cleaning', 'Move-in / move-out', 'Vacation rental turnover', 'Not sure yet'],
  commercial: ['Office', 'Retail', 'Medical office', 'Restaurant', 'Other / not sure'],
};

// One line of plain text: no control characters (so nothing can break an
// email header), single spaces, capped length.
export function cleanLine(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function validateQuoteRequest(body) {
  const side = body && (body.side === 'commercial' ? 'commercial' : body.side === 'residential' ? 'residential' : null);
  if (!side) return { error: 'Please pick home or business.' };
  const name = cleanLine(body.name, 120);
  const email = cleanLine(body.email, 254);
  const phone = cleanLine(body.phone, 40);
  const address = cleanLine(body.address, 300);
  const service = cleanLine(body.service, 80);
  const page = cleanLine(body.page, 120) || null;
  // The form no longer asks for a service (the calculator covers it), so a
  // missing one is stored as "Not given". A service that is sent must still be
  // one from the list.
  if (!name || !email || !phone || !address) {
    return { error: 'Please fill in your name, phone, email and address.' };
  }
  if (!EMAIL_RE.test(email)) return { error: 'Please enter a valid email address.' };
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15 || !/^[0-9+().\-\s]+$/.test(phone)) {
    return { error: 'Please enter a valid phone number.' };
  }
  if (address.length < 5) return { error: 'Please enter the property address.' };
  if (service && !QUOTE_SERVICES[side].includes(service)) return { error: 'Please pick a service.' };
  return { value: { side, name, email, phone, address, service: service || 'Not given', page } };
}
