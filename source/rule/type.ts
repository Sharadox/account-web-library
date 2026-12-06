import type { PunishmentType } from "@sharadox/account-web-library/punishment-type/type";

/** What defining a Rule came to. */
export type RuleDefinition =
  | { defined: true; ruleId: string }
  | { defined: false; reason: "owner" | "defined-identifier-invalid" | "ban-invalid" | "punishment-invalid" };

/** What deleting a Rule came to. */
export type RuleDeletion = { deleted: true } | { deleted: false; reason: "owner" | "none" };

/** A Punishment a Rule carries: a Ban for `seconds` (null: permanent). */
export interface RulePunishment {
  type: PunishmentType;
  /** How long it lasts (null: permanent). */
  seconds: number | null;
}

/** A public Rule and the Punishments it carries (none: breaking it is only recorded nowhere). */
export interface DefinedRule {
  id: string;
  identifier: string;
  punishments: RulePunishment[];
}
