import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

export interface AccountButtonProperties {
  locale: AccountLocale;
  /** The Authentication page (`accountAuthenticationPath(locale, here)`). */
  href: string;
  /** Whether this browser holds an Access, on its way. */
  signedIn: Promise<boolean>;
}
