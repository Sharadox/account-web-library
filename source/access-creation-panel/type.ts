import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";

/** One Action, by identifiers. */
export interface ActionReference {
  applicationIdentifier: string;
  actionIdentifier: string;
}

/**
 * What creating an Access asks for: its one Application (an Access is valid there only), that Application's specific
 * Actions (none: whatever the account may there) and its expiration.
 */
export interface AccessCreationRequest {
  applicationIdentifier: string;
  actionIdentifiers: string[];
  /** An ISO date, or null: never expires. */
  expiresAt: string | null;
}

export interface AccessCreationPanelProperties {
  locale: AccountLocale;
  /** The Actions an Access may be limited to, on their way: their Applications are the ones an Access may be for. */
  actions: Promise<ActionReference[]>;
  /** The words of Application and Action identifiers. */
  words: IdentifierWords;
  /** The server action around `createAccess`: the token (shown once), or why not. */
  createAccess: (request: AccessCreationRequest) => Promise<{ status: "created"; token: string } | ScreenRefusal>;
}
