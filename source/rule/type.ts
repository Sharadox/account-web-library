/** What defining a Rule came to (`punishment-invalid`: a Punishment twice, or one the Application doesn't define). */
export type RuleDefine =
  | { defined: true; ruleId: string }
  | { defined: false; reason: "owner" | "defined-identifier-invalid" | "duration-invalid" | "punishment-invalid" };

/** What deleting a Rule came to. */
export type RuleDelete = { deleted: true } | { deleted: false; reason: "owner" | "none" };

/** What linking a Rule to a Punishment came to (`none`: no such Rule or Punishment in the Application). */
export type RulePunishmentSet = { set: true } | { set: false; reason: "owner" | "none" | "duration-invalid" };

/** What unlinking a Punishment from a Rule came to. */
export type RulePunishmentDelete = { deleted: true } | { deleted: false; reason: "owner" | "none" };

/** A Punishment a Rule carries, by identifier, and how long it lasts once issued. */
export interface RulePunishment {
  /** The Punishment (`ban`). */
  identifier: string;
  /** How long it lasts, in seconds (null: permanent). */
  seconds: number | null;
}

/** A public Rule and the Punishments it carries (none: breaking it is only recorded nowhere). */
export interface DefinedRule {
  id: string;
  identifier: string;
  punishments: RulePunishment[];
}
