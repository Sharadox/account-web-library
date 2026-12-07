import type { CreatableAccessKind } from "@sharadox/account-web-library/access-kind/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";
import type { Way } from "@sharadox/account-web-library/way/type";

/** One way of an Action, by identifiers. */
export interface ActionReference {
  applicationIdentifier: string;
  actionIdentifier: string;
  way: Way;
}

/**
 * What creating an Access asks for: its kind (chosen, no default), its one Application (an Access is valid there only), its specific Authorizations,
 * ways of that Application's Actions (none: whatever the account may there) and its expiration.
 */
export interface AccessCreateRequest {
  /** What it is for: an artificial intelligence agent or a program's code (never `human`: only signing in makes those). */
  kind: CreatableAccessKind;
  applicationIdentifier: string;
  authorizations: { actionIdentifier: string; way: Way }[];
  /** An ISO date, or null: never expires. */
  expiresAt: string | null;
}

export interface AccessCreatePanelProperties {
  locale: AccountLocale;
  /** The ways of Actions an Access may be limited to, on their way: their Applications are the ones an Access may be for. */
  actions: Promise<ActionReference[]>;
  /** The words of Application and Action identifiers. */
  words: IdentifierWords;
  /** The server action around `createAccess`: the token (shown once), or why not. */
  createAccess: (request: AccessCreateRequest) => Promise<{ status: "created"; token: string } | ScreenRefusal>;
}
