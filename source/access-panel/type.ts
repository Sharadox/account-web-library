import type { AccessKind } from "@sharadox/account-web-library/access-kind/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ListedAccessAction } from "@sharadox/account-web-library/access-list/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageRead } from "@sharadox/account-web-library/paged-list/type";

/** An Access as the list shows it (`listAccesses`, its dates as ISO strings). */
export interface ListedAccessView {
  id: string;
  createdAt: string;
  /** Null: never expires. */
  expiresAt: string | null;
  /** The Access this page was asked with. */
  current: boolean;
  /** What it is: `human` (signed in), `artificial-intelligence` or `application` (a key). */
  kind: AccessKind;
  /** The one Application it works for. */
  applicationIdentifier: string;
  /** Its specific Authorizations, ways of Actions (empty: whatever the account's Roles permit). */
  actions: ListedAccessAction[];
}

export interface AccessPanelProperties {
  locale: AccountLocale;
  /** The account's Accesses, on their way. */
  accesses: Promise<Page<ListedAccessView>>;
  /** Reads the next page of Accesses (a server action around `listAccesses`), as the list's end scrolls near. */
  readAccessPage: PageRead<ListedAccessView>;
  /** The words of Application and Action keys. */
  words: IdentifierWords;
  /** The server action around `deleteAccess`. */
  deleteAccess: (accessId: string) => Promise<ScreenAnswer>;
  /** The server action around `deleteAllAccesses` (signs this browser out too). */
  deleteAllAccesses: () => Promise<ScreenAnswer>;
}
