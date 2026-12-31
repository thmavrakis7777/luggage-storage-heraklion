import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

/**
 * A dialable number as +306951508538, or undefined. Greek numbers must match
 * the numbering plan; for other countries only the country code and length are
 * checked, because the library's prefix lists lag behind and would turn real
 * customers away. It can't tell whether the line exists. Without a country code the number is read as Greek, so foreign
 * visitors have to include theirs. Shared by the booking form (loaded on
 * demand — the numbering plans are large) and the server (authoritative).
 */
export function toE164(raw: string): string | undefined {
  // Slashes are common separators the parser doesn't expect.
  const phone = parsePhoneNumberFromString(raw.replace(/\//g, ' ').trim(), 'GR');
  if (!phone || phone.ext) return undefined;
  const ok = phone.countryCallingCode === '30' ? phone.isValid() : phone.isPossible();
  return ok ? phone.number : undefined;
}

/** The same number spaced for reading, e.g. +30 695 150 8538. */
export function formatPhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
