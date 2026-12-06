import type { RulePunishment } from "@sharadox/account-web-library/rule/type";

/** An account the preparation makes when missing: its Name, Identifier and Email (its Contact). */
export interface PreparedAccount {
  name: string;
  identifier: string;
  email: string;
}

/** A public Rule of the site's Application and the Punishments it carries. */
export interface PreparedRule {
  identifier: string;
  punishments: RulePunishment[];
}

/** What the account system is set up with. */
export interface AccountPreparation {
  /** The account that owns the site's Application (its Email from configuration); null until it is configured. */
  owner: PreparedAccount | null;
  /** The public Rules: a Rule left out is deleted, a changed one changes. */
  rules: readonly PreparedRule[];
  /**
   * Test accounts for previews, made only on development branches (`development`, `<feature>.development`), never on
   * `index`: production gets only the owner.
   */
  previewAccounts?: readonly PreparedAccount[];
}
