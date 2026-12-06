/** One `@`, something either side, no spaces: the shape, not deliverability (the Authentication Code proves that). */
const SHAPE = /^[^\s@]+@[^\s@]+$/;

/** The longest address (RFC 5321's path limit, less the brackets). */
const MAXIMUM_LENGTH = 320;

/**
 * An Email in the one form it is stored and compared in: trimmed and lowercase. Throws for text that isn't an email
 * address (or is longer than 320 characters).
 *
 * @example
 * normalizeEmail(" Luis@Example.com "); // "luis@example.com"
 */
export function normalizeEmail(address: string): string {
  const normalized = address.trim().toLowerCase();
  if (!SHAPE.test(normalized) || normalized.length > MAXIMUM_LENGTH) throw new Error("this is not an email address");
  return normalized;
}
