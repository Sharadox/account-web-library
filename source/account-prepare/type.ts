import type { RulePunishment } from "@sharadox/account-web-library/rule/type";
import type { SubApplicationSetUp } from "@sharadox/account-web-library/sub-application-set-up/type";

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
export interface AccountPrepare {
  /** The account that owns the site's Application (its Email from configuration); null until it is configured. */
  owner: PreparedAccount | null;
  /** The public Rules: a Rule left out is deleted, a changed one changes. */
  rules: readonly PreparedRule[];
  /**
   * Test accounts for previews, made only on development branches (`development`, `<feature>.development`), never on
   * `index`: production gets only the owner.
   */
  previewAccounts?: readonly PreparedAccount[];
  /**
   * The sub-Applications of the site's Application (an application at `application.<domain>`, such as a platform), set up after it with
   * `setUpSubApplication`: their Actions, Roles and, off production, their preview accounts with their Roles.
   */
  subApplications?: readonly SubApplicationSetUp[];
}
