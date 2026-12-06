import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

export interface AccountDeletionCardProperties {
  locale: AccountLocale;
  /** The account's Identifier (without the `@`), on its way: typed to confirm. */
  identifier: Promise<string>;
  /** The server action around `deleteAccount` (it signs out and leads away afterwards). */
  deleteAccount: () => Promise<ScreenAnswer>;
}
