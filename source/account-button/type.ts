import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

export interface AccountButtonProperties {
  locale: AccountLocale;
  /** The Authentication page (`accountAuthenticationPath(locale, here)`), on this site or the account's own. */
  href: string;
  /** Whether this browser holds an Access, on its way. */
  signedIn: Promise<boolean>;
  /**
   * Comes back to this page after signing in: the page's whole address (path and query, no fragment) goes to the
   * Authentication page as its `return`, which checks it.
   */
  returnHere?: boolean;
}
