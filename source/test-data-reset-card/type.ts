import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

export interface TestDataResetCardProperties {
  locale: AccountLocale;
  /** The server action that resets the test data (refusing anywhere but a development deployment and database). */
  resetTestData: () => Promise<ScreenAnswer>;
  /** Where to go once reset (everyone is signed out): the sign-in page. */
  signInHref: string;
}
