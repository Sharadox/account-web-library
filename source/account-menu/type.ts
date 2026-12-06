import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";

/** An account as the menu shows it. */
export interface MenuAccount {
  accountId: string;
  name: string;
  /** Without the `@`. */
  identifier: string;
  /** Its Avatar's address (any image type, shown as uploaded), or null for its initials. */
  avatarUrl: string | null;
}

/** Who is signed in on this browser. */
export interface SignedInAccounts {
  /** The account in use, with its Authorization Groups (by identifiers; the Index one is never shown). */
  current: MenuAccount & { authorizationGroups: readonly { applicationIdentifier: string; groupIdentifier: string }[] };
  /** The browser's other signed-in accounts. */
  others: readonly MenuAccount[];
}

export interface AccountMenuProperties {
  locale: AccountLocale;
  /** Who is signed in, on its way; null when no one is (the menu then shows nothing). */
  accounts: Promise<SignedInAccounts | null>;
  /** The words of Authorization Group keys. */
  words: IdentifierWords;
  /** Account Settings. */
  settingsHref: string;
  /** The Authentication page, to add another account. */
  addAccountHref: string;
  /** The server action that makes the form's `account` the one in use. */
  switchAccount: (form: FormData) => Promise<void>;
  /** The server action that signs out the form's `account`, or every account when it's empty. */
  signOut: (form: FormData) => Promise<void>;
}
