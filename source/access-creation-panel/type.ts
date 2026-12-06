import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";
import type { ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";

/** One Action, by keys. */
export interface ActionReference {
  applicationKey: string;
  actionKey: string;
}

/** What creating an Access asks for: its specific Actions (none: whatever the account may) and its expiration. */
export interface AccessCreationRequest {
  actions: ActionReference[];
  /** An ISO date, or null: never expires. */
  expiresAt: string | null;
}

export interface AccessCreationPanelProperties {
  locale: AccountLocale;
  /** The Actions an Access may be limited to, on their way. */
  actions: Promise<ActionReference[]>;
  /** The words of Application and Action keys. */
  words: KeyWords;
  /** The server action around `createAccess`: the token (shown once), or why not. */
  createAccess: (request: AccessCreationRequest) => Promise<{ status: "created"; token: string } | ScreenRefusal>;
}
