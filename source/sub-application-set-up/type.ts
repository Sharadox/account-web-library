import type { AccountAction } from "@sharadox/account-web-library/account-application/type";
import type { PreparedAccount } from "@sharadox/account-web-library/account-prepare/type";
import type { Way } from "@sharadox/account-web-library/way/type";
import type { DeclaredCommunication } from "@sharadox/account-web-library/declared-communication/type";

/**
 * A Role a sub-Application declares (`<rolePrefix>-index` for its Index Role, which every account has): the ways it
 * permits, by Action identifier. Its identifier is unique across every Application.
 */
export interface SubApplicationRole {
  identifier: string;
  actions: Readonly<Record<string, readonly Way[]>>;
}

/** A test account for previews (made when missing, off production only) and the sub-Application's Roles it is given. */
export interface SubApplicationPreviewAccount extends PreparedAccount {
  roles: readonly string[];
}

/** What a sub-Application declares in the account system. */
export interface SubApplicationSetUp {
  /** Its identifier (`luis-pires-decor-platform-web-application`). */
  identifier: string;
  /** Its parent's (`luis-pires-decor-web-application`), set up already: it owns the sign-in and gives the owner. */
  parentIdentifier: string;
  /**
   * The start of its Index and Ban Roles' identifiers (`platform` → `platform-index`, `platform-ban`): a Role's
   * identifier is unique across every Application, and the parent's are `index` and `ban`.
   */
  rolePrefix: string;
  /** Its Actions: nouns, each done in some of the four ways, with the Authentication requirement per way. */
  actions: readonly AccountAction[];
  /** Its Roles; `<rolePrefix>-ban` is set up by itself (prohibiting every way, given by the parent's Ban Punishment). */
  roles: readonly SubApplicationRole[];
  /** The languages it speaks besides English (BCP 47: `["pt"]`). */
  languages?: readonly string[];
  /**
   * The Communications it sends its accounts through the account site (`answerCommunicationSend`), each
   * `declareCommunication`'s: made when missing (on every type, the bell and the Emails), and it alone may send them;
   * one no longer declared can't be sent (its Communication stays, with the accounts' settings and bell entries).
   */
  communications?: readonly DeclaredCommunication[];
  /** Test accounts for previews, with their Roles: made only off `index` (production gets none). */
  previewAccounts?: readonly SubApplicationPreviewAccount[];
}
