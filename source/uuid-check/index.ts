/** Eight, four, four, four and twelve hexadecimal digits. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Whether text has a UUID's shape, so an id from a request that isn't one never reaches the database (where it would
 * fail as a type error instead of finding nothing).
 *
 * @example
 * if (!isUuid(communicationId)) return { deleted: false, reason: "none" };
 */
export function isUuid(text: string): boolean {
  return UUID.test(text);
}
