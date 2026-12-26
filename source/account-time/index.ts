import { formattingLocale } from "@sharadox/account-web-library/language";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

const FORMATS = {
  en: new Intl.DateTimeFormat(formattingLocale("en"), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Lisbon",
  }),
  pt: new Intl.DateTimeFormat(formattingLocale("pt"), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Lisbon",
  }),
};

/**
 * A moment for the account screens (devices, activity, Communications), in the reader's language and Portugal's time
 * zone, so the server and the browser write the same text.
 *
 * @example
 * formatAccountTime("2026-07-01T12:05:00.000Z", "en"); // "Jul 1, 2026, 1:05 PM"
 */
export function formatAccountTime(iso: string, locale: AccountLocale): string {
  return FORMATS[locale].format(new Date(iso));
}
