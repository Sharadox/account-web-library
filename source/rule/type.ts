/** What defining a Rule came to. */
export type RuleDefinition =
  { defined: true; ruleId: string } | { defined: false; reason: "owner" | "key-invalid" | "ban-invalid" };

/** What deleting a Rule came to. */
export type RuleDeletion = { deleted: true } | { deleted: false; reason: "owner" | "none" };

/** A public Rule and its Penalty: a Ban of `seconds` (null: permanent), or null when the Penalty isn't a Ban. */
export interface DefinedRule {
  id: string;
  key: string;
  ban: { seconds: number | null } | null;
}
