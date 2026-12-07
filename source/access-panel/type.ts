import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ListedAccessAction } from "@sharadox/account-web-library/access-list/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** An Access as the list shows it (`listAccesses`, its dates as ISO strings). */
export interface ListedAccessView {
  id: string;
  createdAt: string;
  /** Null: never expires. */
  expiresAt: string | null;
  /** The Access this page was asked with. */
  current: boolean;
  /** The one Application it works for. */
  applicationIdentifier: string;
  /** Its specific Authorizations, ways of Actions (empty: whatever the account's Roles permit). */
  actions: ListedAccessAction[];
}

export interface AccessPanelProperties {
  locale: AccountLocale;
  /** The account's Accesses, on their way. */
  accesses: Promise<ListedAccessView[]>;
  /** The words of Application and Action keys. */
  words: IdentifierWords;
  /** The server action around `deleteAccess`. */
  deleteAccess: (accessId: string) => Promise<ScreenAnswer>;
  /** The server action around `deleteAllAccesses` (signs this browser out too). */
  deleteAllAccesses: () => Promise<ScreenAnswer>;
}
