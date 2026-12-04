// Spam-bot trap for the public forms (contact, quick quote).
//
// Each form has one extra field that people never see (hidden off-screen,
// skipped by the keyboard and screen readers, autofill off). Simple bots fill
// in every field they find, so a value there means a bot. The endpoint then
// answers as if it worked, so the bot learns nothing, but nothing is saved
// and no email goes out.
export const HONEYPOT_FIELD = 'hp_field';

export function isHoneypotTripped(body) {
  if (!body || typeof body !== 'object') return false;
  const v = body[HONEYPOT_FIELD];
  return typeof v === 'string' ? v.trim() !== '' : v !== undefined && v !== null && v !== false;
}
