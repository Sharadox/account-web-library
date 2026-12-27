import type { AccessType } from "@sharadox/account-web-library/access-type/type";
import type { ListedAccessAction } from "@sharadox/account-web-library/access-list/type";
import type { AccountRole } from "@sharadox/account-web-library/role/type";

/** A Punishment Review and its decision (null: not decided yet). */
export interface ExportedPunishmentReview {
  statement: string;
  createdAt: string;
  decision: { outcome: "upheld"; decidedAt: string } | null;
}

/**
 * Everything the account model keeps about an account, for downloading one's own data (GDPR articles 15 and 20):
 * plain JSON, every time in ISO 8601, never a secret, a token or a hash.
 */
export interface AccountExport {
  exportedAt: string;
  /** `lastActiveOn`: the last day it was active (`yyyy-mm-dd`, UTC), its creation day until then. */
  account: { name: string; createdAt: string; lastActiveOn: string };
  identifier: string;
  emails: { address: string; required: boolean; createdAt: string }[];
  authenticationMethods: {
    type: "email" | "authenticator-application" | "passkey";
    required: boolean;
    createdAt: string;
  }[];
  accesses: {
    createdAt: string;
    expiresAt: string | null;
    authenticatedAt: string | null;
    /** What it is (its type): `human`, `artificial-intelligence` or `application`. */
    type: AccessType;
    applicationIdentifier: string;
    /** Its specific Authorizations (none: everything its account's Roles permit). */
    authorizations: ListedAccessAction[];
  }[];
  /** The Roles given to it by hand, the Index Role included (those of its Punishments are with them). */
  roles: AccountRole[];
  applications: { identifier: string; createdAt: string }[];
  /** Its Application Accounts: the Applications it uses. */
  applicationAccounts: { applicationIdentifier: string; createdAt: string }[];
  /** The Communications in its bells, each in an Application's. */
  communications: { applicationIdentifier: string; identifier: string; createdAt: string; readAt: string | null }[];
  /**
   * The Communications it turned off: in an Application's bell (`applicationIdentifier`, `address` null), or for one of
   * its Emails (`address`, `applicationIdentifier` null).
   */
  disabledCommunications: {
    identifier: string;
    type: "application" | "contact";
    applicationIdentifier: string | null;
    address: string | null;
  }[];
  /** The language chosen for everything sent to the account (BCP 47: `pt`; English until another is chosen). */
  language: string;
  avatar: { contentType: string; byteSize: number; createdAt: string } | null;
  /** Its issued Punishments in force. */
  issuedPunishments: {
    applicationIdentifier: string;
    punishmentIdentifier: string;
    ruleIdentifier: string;
    roleIdentifiers: string[];
    createdAt: string;
    endsAt: string | null;
    reviews: ExportedPunishmentReview[];
  }[];
  /**
   * Whether its end-to-end encryption is set up, and its keys' generation (null before): never its keys or their
   * wraps, which only the person's own devices can open.
   */
  encryption: { setUp: boolean; generation: number | null };
  /** What other Applications keep about the account (`AccountExportContribution`), in the order given. */
  contributions: { applicationIdentifier: string; data: unknown }[];
}

/**
 * What another Application (a sub-Application, such as a platform) keeps about an account, for the account's data
 * download: plain JSON, never a secret, a token or a hash.
 */
export interface AccountExportContribution {
  /** The Application whose data it is: the download shows it under this identifier. */
  applicationIdentifier: string;
  read: (question: { accountId: string; now: number }) => Promise<unknown>;
}
