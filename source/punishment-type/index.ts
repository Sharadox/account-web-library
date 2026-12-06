import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { PunishmentType } from "@sharadox/account-web-library/punishment-type/type";

/** Every kind of Punishment, as the `punishment_type` table holds them (by identifier; the words are the site's). */
export const PUNISHMENT_TYPES: readonly PunishmentType[] = ["ban"];

/**
 * The ids of the Punishment types, by identifier, as the database holds them (a migration adds each type).
 *
 * @example
 * const { ban } = await punishmentTypeIds(database);
 */
export async function punishmentTypeIds(database: Kysely<AccountDatabase>): Promise<Record<PunishmentType, string>> {
  const rows = await database.selectFrom("punishment_type").select(["id", "identifier"]).execute();
  return Object.fromEntries(rows.map(({ id, identifier }) => [identifier, id])) as Record<PunishmentType, string>;
}
