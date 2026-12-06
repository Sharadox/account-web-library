import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { PunishmentLifting } from "@sharadox/account-web-library/punishment-lifting/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Lifts a Punishment directly (only the owner of its Application): it is deleted with its reviews, nothing of it kept,
 * as when a Punishment Review lifts it.
 *
 * @example
 * await liftPunishment(database, { actorAccountId, punishmentId }); // { lifted: true }
 */
export async function liftPunishment(
  database: Kysely<AccountDatabase>,
  { actorAccountId, punishmentId }: { actorAccountId: string; punishmentId: string },
): Promise<PunishmentLifting> {
  if (!isUuid(punishmentId)) return { lifted: false, reason: "none" };
  const punishment = await database
    .selectFrom("punishment")
    .innerJoin("rule", "rule.id", "punishment.rule_id")
    .innerJoin("application", "application.id", "rule.application_id")
    .select("application.owner_account_id")
    .where("punishment.id", "=", punishmentId)
    .executeTakeFirst();
  if (!punishment) return { lifted: false, reason: "none" };
  if (punishment.owner_account_id !== actorAccountId) return { lifted: false, reason: "owner" };
  await database.deleteFrom("punishment").where("id", "=", punishmentId).execute();
  return { lifted: true };
}
