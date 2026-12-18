import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

export interface TestDataResetCardProperties {
  locale: AccountLocale;
  /**
   * The site's reset route (`POST`, answering `{ status: "done" }` or `{ status: "refused", reason }`), refusing anywhere
   * but a development deployment on the development database.
   */
  href: string;
  /** Where to go once reset (everyone is signed out): the sign-in page. */
  signInHref: string;
}
