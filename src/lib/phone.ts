/** Accepted phone format, shared by the booking form (instant feedback) and
 * the server schema (authoritative): an optional leading +, then
 * digits, spaces, brackets or dashes, with 7–15 digits in all. Deliberately
 * loose: a wrong number costs less than a lost booking. Kept free of zod so the form can
 * import it without pulling the schema library into the browser bundle. */
const PHONE_PATTERN = /^[+\d][\d\s()-]{5,19}$/;

export function isPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '').length;
  return PHONE_PATTERN.test(phone) && digits >= 7 && digits <= 15;
}

/** Dots and slashes are common separators (e.g. 695.150.8538) that
 * isPhone doesn't allow — they become spaces instead of getting a
 * real number rejected. */
export function normalizePhone(raw: string): string {
  return raw.replace(/[./]/g, ' ').trim();
}
