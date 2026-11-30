// Carries what a visitor entered for a site over 5,000 sq ft (the commercial
// calculator or the quote helper) into the contact form, so a custom quote
// request arrives already filled in. The draft lives in sessionStorage, not
// the address bar, so a name or phone number never lands in a URL or a log.
// Everything read back is checked and turned into plain text: nothing here
// is ever written into the page as HTML.
(function (root) {
  var KEY = 'gpc_custom_quote';
  var MAX_AGE_MS = 2 * 60 * 60 * 1000; // a draft older than 2 hours is dropped
  var TYPES = ['Standard office', 'Retail / high traffic', 'Medical', 'Restaurant'];
  var TIERS = ['Essential', 'Preferred', 'Premium'];

  function text(v, max) {
    if (typeof v !== 'string' && typeof v !== 'number') return '';
    // Drop control characters (keep line breaks), collapse to the limit.
    var s = String(v).replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').trim();
    return s.length > max ? s.slice(0, max) : s;
  }
  function num(v, lo, hi) {
    var n = Number(v);
    return isFinite(n) && n >= lo && n <= hi ? n : null;
  }
  function pick(v, list) { return list.indexOf(v) >= 0 ? v : ''; }

  function sanitize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var d = {
      sqft: num(raw.sqft, 1, 10000000),
      propertyType: pick(raw.propertyType, TYPES),
      visitsPerWeek: num(raw.visitsPerWeek, 1, 7),
      tier: pick(raw.tier, TIERS),
      plan: text(raw.plan, 60),
      restrooms: num(raw.restrooms, 0, 500),
      breakRooms: num(raw.breakRooms, 0, 500),
      offices: num(raw.offices, 0, 5000),
      entrances: num(raw.entrances, 0, 500),
      areas: num(raw.areas, 0, 5000),
      occupancy: text(raw.occupancy, 80),
      hardFloorPct: text(raw.hardFloorPct, 80),
      afterHours: text(raw.afterHours, 80),
      firstName: text(raw.firstName, 80),
      lastName: text(raw.lastName, 80),
      phone: text(raw.phone, 40),
      address: text(raw.address, 200),
      notes: text(raw.notes, 2000),
      startPerVisit: num(raw.startPerVisit, 0, 10000000),
      startMonthly: num(raw.startMonthly, 0, 100000000),
    };
    if (d.sqft === null) return null;
    return d;
  }

  function save(draft) {
    try { sessionStorage.setItem(KEY, JSON.stringify(Object.assign({}, draft, { savedAt: Date.now() }))); } catch (e) { /* storage off: the form just starts empty */ }
  }
  function read() {
    try {
      var raw = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (!raw || !(Date.now() - Number(raw.savedAt) < MAX_AGE_MS)) return null;
      return sanitize(raw);
    } catch (e) { return null; }
  }
  function clear() { try { sessionStorage.removeItem(KEY); } catch (e) { /* nothing to clear */ } }

  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }

  // The message the form opens with. The visitor can edit it before sending.
  function toMessage(d) {
    var lines = ['Custom quote request (site over 5,000 sq ft)', 'Square feet: ' + d.sqft.toLocaleString('en-US')];
    if (d.propertyType) lines.push('Business type: ' + d.propertyType);
    if (d.visitsPerWeek !== null) lines.push('Visits a week: ' + d.visitsPerWeek);
    if (d.tier) lines.push('Tier: ' + d.tier);
    if (d.plan) lines.push('Billing plan: ' + d.plan);
    var rooms = [['Restrooms', d.restrooms], ['Break rooms', d.breakRooms], ['Offices', d.offices], ['Entrances', d.entrances], ['Areas', d.areas]]
      .filter(function (r) { return r[1] !== null; }).map(function (r) { return r[0] + ': ' + r[1]; });
    if (rooms.length) lines.push(rooms.join(', '));
    if (d.occupancy) lines.push('Occupancy: ' + d.occupancy);
    if (d.hardFloorPct) lines.push('Hard floor: ' + d.hardFloorPct);
    if (d.afterHours) lines.push('After hours: ' + d.afterHours);
    if (d.address) lines.push('Address: ' + d.address);
    if (d.startPerVisit !== null) {
      lines.push('Starting estimate shown: about ' + money(d.startPerVisit) + ' a visit' +
        (d.startMonthly !== null ? ' (about ' + money(d.startMonthly) + ' a month)' : ''));
    }
    if (d.notes) lines.push('Notes: ' + d.notes);
    return lines.join('\n');
  }

  root.GPC_CUSTOM_QUOTE = { KEY: KEY, save: save, read: read, clear: clear, sanitize: sanitize, toMessage: toMessage };
})(typeof window !== 'undefined' ? window : globalThis);
