import { z } from "zod";

/** The longest address a Communication may carry. */
const LONGEST_ADDRESS = 2048;

/**
 * A Communication's address (its button's link): `https`, without a user name or password, on exactly one of the
 * sending Application's origins (`productOrigins`, the same branch's: production never links to a preview), at most
 * 2,048 characters.
 *
 * @example
 * const address = communicationAddressShape(["https://calendar.sharadox.com"]);
 * address.safeParse("https://calendar.sharadox.com/en/calendar/day").success; // true
 */
export function communicationAddressShape(origins: readonly string[]) {
  return z
    .string()
    .max(LONGEST_ADDRESS)
    .refine((text) => {
      const address = URL.parse(text);
      return (
        address !== null &&
        address.protocol === "https:" &&
        address.username === "" &&
        address.password === "" &&
        origins.includes(address.origin)
      );
    });
}

/**
 * An instant in ISO 8601, in UTC (ending in `Z`, no offset), a real date and time.
 *
 * @example
 * utcInstantShape.safeParse("2027-01-04T14:00:00Z").success; // true
 */
export const utcInstantShape = z.iso.datetime();

/** An IANA time zone's spelling: `UTC`, or areas and places joined by `/`. */
const TIME_ZONE = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/;

/**
 * An IANA time zone the platform knows (`Europe/Lisbon`, `UTC`), never an offset (`+01:00`).
 *
 * @example
 * timeZoneShape.safeParse("Europe/Lisbon").success; // true
 */
export const timeZoneShape = z
  .string()
  .max(100)
  .regex(TIME_ZONE)
  .refine((name) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: name });
      return true;
    } catch {
      return false;
    }
  });
