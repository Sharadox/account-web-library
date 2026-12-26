import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { SignedInAccounts } from "@sharadox/account-web-library/account-menu/type";

/** What the account site answers about this browser (`REMOTE_ACCOUNT_PATH.read`): who is signed in, and the bell's count. */
export interface RemoteAccountState {
  /** Null when nobody is signed in; Avatars by absolute address. */
  accounts: SignedInAccounts | null;
  unread: number;
}

export interface RemoteAccountProperties {
  locale: AccountLocale;
  /** The account site's origin on this deployment's branch (`https://development.account.example.com`). */
  address: string;
}

export interface RemoteAccountBarProperties extends RemoteAccountProperties {
  /** The words of Role and Communication identifiers. */
  words: IdentifierWords;
}
