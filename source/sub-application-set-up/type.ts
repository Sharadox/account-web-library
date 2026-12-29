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
  /**
   * Not open yet (false by default): only the accounts its entry Role, `<rolePrefix>-entry`, holds get in (its owner
   * on every branch, the preview accounts off production, and those the owner gives the Role); every other account
   * gets `closed` from `may` (403 on every API) and the "Not Open Yet" page (`readApplicationEntry`,
   * `ApplicationClosed`). Opened again (false), the entry Role and its members stay.
   */
  closed?: boolean;
  /**
   * Its Roles; `<rolePrefix>-ban` (prohibiting every way, given by the parent's Ban Punishment) and `<rolePrefix>-entry`
   * (the accounts let into it while closed) are set up by themselves, never declared.
   */
  roles: readonly SubApplicationRole[];
  /**
   * The ways its Ban Role leaves alone (none by default): a banned account keeps these through its other Roles, so it
   * can still read and download its own data (`[{ action: "folder", way: "read" }, { action: "export", way: "read" }]`).
   * Each must be a declared way of a declared Action; taken away, the Ban Role prohibits that way again.
   */
  banExceptions?: readonly { action: string; way: Way }[];
  /**
   * Its return addresses for Sign In with… (none by default): exact addresses and branch patterns
   * (`https://*.development.<host>/<path>`, honored only off production), each checked as `addApplicationAddress`
   * checks it (one that isn't one throws, writing nothing); each missing one is added, none is ever removed.
   */
  returnAddresses?: readonly string[];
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
