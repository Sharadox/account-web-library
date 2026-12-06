import type { PunishmentType } from "@sharadox/account-web-library/punishment-type/type";

/** A Punishment in force on an account. */
export interface ActivePunishment {
  punishmentId: string;
  applicationIdentifier: string;
  /** The Rule broken, as an identifier (the words come from internationalization). */
  ruleIdentifier: string;
  /** Its type (`ban`). */
  type: PunishmentType;
  createdAt: Date;
  /** Null: permanent. */
  endsAt: Date | null;
  /** How many Punishment Reviews were asked for (at most two). */
  reviewCount: number;
}
