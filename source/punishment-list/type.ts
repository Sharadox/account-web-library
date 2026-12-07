/** A Punishment issued to an account and in force. */
export interface ActiveIssuedPunishment {
  issuedPunishmentId: string;
  applicationIdentifier: string;
  /** The Punishment (`ban`), as an identifier (the words come from internationalization). */
  punishmentIdentifier: string;
  /** The Rule broken, as an identifier. */
  ruleIdentifier: string;
  /** The Roles it gives while in force. */
  roleIdentifiers: string[];
  createdAt: Date;
  /** Null: permanent. */
  endsAt: Date | null;
  /** How many Punishment Reviews were asked for (at most two). */
  reviewCount: number;
}

/** A Punishment an Application issued, as its owner sees it. */
export interface IssuedPunishmentView {
  issuedPunishmentId: string;
  punishmentIdentifier: string;
  ruleIdentifier: string;
  createdAt: Date;
  /** Null: permanent. */
  endsAt: Date | null;
  /** The Identifier it holds (null: it holds none). */
  identifier: string | null;
  /** The Emails it holds. */
  addresses: string[];
  reviewCount: number;
}
