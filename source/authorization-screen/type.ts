import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";

/** What Continue and Cancel answer: the address to leave for (back to the Application), or why not. */
export type AuthorizationScreenAnswer = { status: "leave"; address: string } | ScreenRefusal;

/** The authorization request as the screen shows it. */
export interface AuthorizationRequestView {
  /** The Application asking (its words come from `words`). */
  applicationIdentifier: string;
  /** The host of the return address, which a name can't fake. */
  returnHost: string;
  /** The account signing in. */
  account: {
    name: string;
    /** Without the `@`. */
    identifier: string;
    avatarUrl: string | null;
  };
}

export interface AuthorizationScreenProperties {
  locale: AccountLocale;
  /** The request, on its way (not awaited: the screen shows at once). */
  request: Promise<AuthorizationRequestView>;
  /** The Application's words: its name under its identifier. */
  words: IdentifierWords;
  /** The server action that issues the authorization code (`issueAuthorizationCode`) and answers where to go. */
  proceed: () => Promise<AuthorizationScreenAnswer>;
  /** The server action that refuses, answering where to go (the return address with `error=access_denied`). */
  cancel: () => Promise<AuthorizationScreenAnswer>;
  /** The Authentication page, to add (and use) another account. */
  addAccountHref: string;
}
