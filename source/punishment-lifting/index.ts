import { communicate } from "@sharadox/account-web-library/communication";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { PunishmentLifting } from "@sharadox/account-web-library/punishment-lifting/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Lifts a Punishment directly (only the owner of its Application): it is deleted with its reviews, nothing of it kept,
 * as when a Punishment Review lifts it. `deliver` tells the punished account (`punishment-lifted`), when it still
 * exists.
 *
 * @example
 * const result = await liftPunishment(server, { actorAccountId, punishmentId });
 * if (result.lifted) after(result.deliver);
 */
export async function liftPunishment(
  server: AccountServer,
  { actorAccountId, punishmentId, now = Date.now() }: { actorAccountId: string; punishmentId: string; now?: number },
): Promise<PunishmentLifting> {
  const { database } = server;
  if (!isUuid(punishmentId)) return { lifted: false, reason: "none" };
  const punishment = await database
    .selectFrom("punishment")
    .innerJoin("rule", "rule.id", "punishment.rule_id")
    .innerJoin("application", "application.id", "rule.application_id")
    .leftJoin("punishment_identifier", "punishment_identifier.punishment_id", "punishment.id")
    .leftJoin("account_identifier", "account_identifier.identifier_id", "punishment_identifier.identifier_id")
    .select(["application.owner_account_id", "application.identifier as application", "account_identifier.account_id"])
    .where("punishment.id", "=", punishmentId)
    .executeTakeFirst();
  if (!punishment) return { lifted: false, reason: "none" };
  if (punishment.owner_account_id !== actorAccountId) return { lifted: false, reason: "owner" };
  await database.deleteFrom("punishment").where("id", "=", punishmentId).execute();
  const { account_id: accountId, application } = punishment;
  return {
    lifted: true,
    deliver: async () => {
      if (accountId === null) return;
      await communicate(server, { accountId, content: { kind: "punishment-lifted", application }, now });
    },
  };
}
