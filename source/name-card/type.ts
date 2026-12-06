import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

export interface NameCardProperties {
  locale: AccountLocale;
  /** The account's Name, on its way (not awaited: the card shows at once, the value streams in). */
  name: Promise<string>;
  /** The server action around `changeAccountName`. */
  changeName: (name: string) => Promise<ScreenAnswer>;
}
