/** At least two letters, in any alphabet — rejects "12", "..", "-". */
export const NAME_PATTERN = /\p{L}.*\p{L}/u;
