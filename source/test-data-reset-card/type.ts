import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

export interface TestDataResetCardProperties {
  locale: AccountLocale;
  /**
   * The site's reset route (`POST`, answering `{ status: "done" }` or `{ status: "refused", reason }`), refusing anywhere
   * but a development deployment on the development database.
   */
  href: string;
  /**
   * The reset routes of the sites built on these accounts, on the same branch (absolute addresses, like
   * `https://development.application.luispiresdecor.com/api/test-data/reset`): each is reset before `href` (so the
   * accounts' cascade finds none of their rows) and again after it (to seed on the new accounts), from this browser
   * with its cookies (`credentials: "include"`, a simple request: Vercel's login cookie passes, no preflight). Each
   * must answer this site's origin with CORS. None by default.
   */
  dependentHrefs?: readonly string[];
  /** Where to go once reset (everyone is signed out): the sign-in page. */
  signInHref: string;
}
