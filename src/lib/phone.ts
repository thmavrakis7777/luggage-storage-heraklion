import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';

function parse(raw: string, country: string) {
  // Slashes are common separators the parser doesn't expect.
  return parsePhoneNumberFromString(raw.replace(/\//g, ' ').trim(), country as CountryCode);
}

/**
 * A dialable number as +306951508538, or undefined. A number typed with its
 * own country code keeps it; otherwise `country` (ISO 3166) applies.
 *
 * Greek numbers must match the numbering plan. For other countries only the
 * country code and length are checked, because the library's prefix lists lag
 * behind and would turn real customers away. It can't tell whether the line
 * exists. Shared by the booking form (loaded on demand — the numbering plans
 * are large) and the server (authoritative).
 */
export function toE164(raw: string, country = 'GR'): string | undefined {
  const phone = parse(raw, country);
  if (!phone || phone.ext) return undefined;
  const ok = phone.countryCallingCode === '30' ? phone.isValid() : phone.isPossible();
  return ok ? phone.number : undefined;
}

/** Splits a valid number for the form: its country, and the rest spaced for
 * reading, e.g. GR and "695 150 8538". The country is undefined where several
 * share a code and the number doesn't settle which. */
export function splitPhone(e164: string): { country?: string; rest: string } {
  const phone = parse(e164, 'GR');
  if (!phone) return { rest: e164 };
  return {
    country: phone.country,
    rest: phone.formatInternational().replace(`+${phone.countryCallingCode} `, ''),
  };
}
