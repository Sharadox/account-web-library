/** What lifting a Punishment came to (`none`: no such Punishment; `owner`: not the owner of its Application). */
export type PunishmentLifting = { lifted: true } | { lifted: false; reason: "none" | "owner" };
