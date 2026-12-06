import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** An Access as the list shows it (`listAccesses`, its dates as ISO strings). */
export interface ListedAccessView {
  id: string;
  createdAt: string;
  /** Null: never expires. */
  expiresAt: string | null;
  /** The Access this page was asked with. */
  current: boolean;
  /** The Application it was given to (Sign In with…), or null. */
  applicationKey: string | null;
  /** Its specific Authorizations (empty: whatever the account's Authorization Groups allow). */
  actions: { applicationKey: string; actionKey: string }[];
}

export interface AccessPanelProperties {
  locale: AccountLocale;
  /** The account's Accesses, on their way. */
  accesses: Promise<ListedAccessView[]>;
  /** The words of Application and Action keys. */
  words: KeyWords;
  /** The server action around `deleteAccess`. */
  deleteAccess: (accessId: string) => Promise<ScreenAnswer>;
  /** The server action around `deleteAllAccesses` (signs this browser out too). */
  deleteAllAccesses: () => Promise<ScreenAnswer>;
}
