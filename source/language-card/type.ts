import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** The account's language and the ones it may choose. */
export interface LanguageView {
  /** The language the account is written to in (BCP 47; English unless it chose another the Application speaks). */
  language: string;
  /** The languages the current Application speaks, English first (`serverLanguages`). */
  languages: readonly string[];
}

export interface LanguageCardProperties {
  locale: AccountLocale;
  /** The account's language and the choices, on their way (not awaited: the card shows at once). */
  language: Promise<LanguageView>;
  /** The server action around `setAccountLanguage`. */
  changeLanguage: (language: string) => Promise<ScreenAnswer>;
}
