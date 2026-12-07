import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

export interface IdentifierCardProperties {
  locale: AccountLocale;
  /** The account's Identifier (without the `@`), on its way. */
  identifier: Promise<string>;
  /** The server action around `identifierAvailability` (with the account's id): checked while typing. */
  identifierAvailability: (value: string) => Promise<{ available: true } | { available: false; reason: string }>;
  /** The server action around `setAccountIdentifier`. */
  setAccountIdentifier: (value: string) => Promise<ScreenAnswer>;
}
