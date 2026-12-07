/** What creating a Punishment came to. */
export type PunishmentCreate =
  | { created: true; punishmentId: string }
  | { created: false; reason: "owner" | "defined-identifier-invalid" | "defined-identifier-taken" };

/** What deleting a Punishment came to (its issued Punishments go with it). */
export type PunishmentDelete = { deleted: true } | { deleted: false; reason: "owner" | "none" };

/** What making a Punishment give a Role came to (`none`: no such Punishment or Role in the Application). */
export type PunishmentRoleAdd = { added: true } | { added: false; reason: "owner" | "none" };

/** What making a Punishment stop giving a Role came to. */
export type PunishmentRoleRemove = { removed: true } | { removed: false; reason: "owner" | "none" };

/** A Punishment an Application defines, with the Roles it gives. */
export interface DefinedPunishment {
  id: string;
  identifier: string;
  roleIdentifiers: string[];
}
