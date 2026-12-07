import { communicate } from "@sharadox/account-web-library/communication";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { PunishmentLift } from "@sharadox/account-web-library/punishment-lift/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Lifts an issued Punishment directly (only the owner of its Application): it is deleted with its reviews and the
 * Roles it gave, nothing of it kept, as when a Punishment Review lifts it. `deliver` tells the punished account
 * (`punishment-lifted`), when it still exists.
 *
 * @example
 * const result = await liftPunishment(server, { actorAccountId, issuedPunishmentId });
 * if (result.lifted) after(result.deliver);
 */
export async function liftPunishment(
  server: AccountServer,
  {
    actorAccountId,
    issuedPunishmentId,
    now = Date.now(),
  }: { actorAccountId: string; issuedPunishmentId: string; now?: number },
): Promise<PunishmentLift> {
  const { database } = server;
  if (!isUuid(issuedPunishmentId)) return { lifted: false, reason: "none" };
  const punishment = await database
    .selectFrom("issued_punishment")
    .innerJoin("punishment", "punishment.id", "issued_punishment.punishment_id")
    .innerJoin("application", "application.id", "punishment.application_id")
    .leftJoin(
      "issued_punishment_identifier",
      "issued_punishment_identifier.issued_punishment_id",
      "issued_punishment.id",
    )
    .leftJoin("account_identifier", "account_identifier.identifier_id", "issued_punishment_identifier.identifier_id")
    .select(["application.owner_account_id", "application.identifier as application", "account_identifier.account_id"])
    .where("issued_punishment.id", "=", issuedPunishmentId)
    .executeTakeFirst();
  if (!punishment) return { lifted: false, reason: "none" };
  if (punishment.owner_account_id !== actorAccountId) return { lifted: false, reason: "owner" };
  await database.deleteFrom("issued_punishment").where("id", "=", issuedPunishmentId).execute();
  const { account_id: accountId, application } = punishment;
  return {
    lifted: true,
    deliver: async () => {
      if (accountId === null) return;
      await communicate(server, { accountId, content: { kind: "punishment-lifted", application }, now });
    },
  };
}
