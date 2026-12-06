import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { communicate } from "@sharadox/account-web-library/communication";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import type {
  IssuedPunishment,
  PunishmentIssue,
  PunishmentIssueResult,
} from "@sharadox/account-web-library/punishment-issue/type";
import type { PunishmentType } from "@sharadox/account-web-library/punishment-type/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Gives an account the Punishments a broken Rule carries (only the owner of the Rule's Application), each attached
 * to the account's Identifier and to every one of its Contacts (not to the account), so deleting the account doesn't
 * escape it. Each lasts as long as the Rule says (a Ban for its duration, or permanently). Accesses stay: a banned
 * account still signs in, to its one screen. `deliver` tells the account (`punishment-issued`).
 *
 * @example
 * const result = await issuePunishment(server, { actorAccountId, ruleId, accountId });
 * if (result.issued) after(result.deliver);
 */
export async function issuePunishment(
  server: AccountServer,
  { actorAccountId, ruleId, accountId, now = Date.now() }: PunishmentIssue,
): Promise<PunishmentIssueResult> {
  const { database } = server;
  if (!isUuid(ruleId) || !isUuid(accountId)) return { issued: false, reason: "none" };
  const rule = await database
    .selectFrom("rule")
    .innerJoin("application", "application.id", "rule.application_id")
    .select(["application.owner_account_id", "application.identifier as application", "rule.identifier"])
    .where("rule.id", "=", ruleId)
    .executeTakeFirst();
  if (!rule) return { issued: false, reason: "none" };
  if (rule.owner_account_id !== actorAccountId) return { issued: false, reason: "owner" };
  const carried = await database
    .selectFrom("rule_punishment")
    .innerJoin("punishment_type", "punishment_type.id", "rule_punishment.punishment_type_id")
    .select(["rule_punishment.punishment_type_id", "punishment_type.identifier as type", "duration_seconds"])
    .where("rule_punishment.rule_id", "=", ruleId)
    .orderBy("punishment_type.identifier")
    .execute();
  if (carried.length === 0) return { issued: false, reason: "punishment" };
  const given = await inTransaction(database, async (transaction): Promise<IssuedPunishment[] | null> => {
    const identifier = await transaction
      .selectFrom("account_identifier")
      .select("identifier_id")
      .where("account_id", "=", accountId)
      .executeTakeFirst();
    if (!identifier) return null;
    const contacts = await transaction
      .selectFrom("account_contact")
      .select("contact_id")
      .where("account_id", "=", accountId)
      .execute();
    const punishments: IssuedPunishment[] = [];
    for (const { punishment_type_id, type, duration_seconds } of carried) {
      const endsAt = duration_seconds === null ? null : new Date(now + duration_seconds * 1000);
      const punishment = await transaction
        .insertInto("punishment")
        .values({ rule_id: ruleId, punishment_type_id, created_at: new Date(now), ends_at: endsAt })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction
        .insertInto("punishment_identifier")
        .values({ punishment_id: punishment.id, identifier_id: identifier.identifier_id })
        .execute();
      await transaction
        .insertInto("punishment_contact")
        .values(contacts.map(({ contact_id }) => ({ punishment_id: punishment.id, contact_id })))
        .execute();
      punishments.push({ punishmentId: punishment.id, type: type as PunishmentType, endsAt });
    }
    return punishments;
  });
  if (given === null) return { issued: false, reason: "none" };
  // The longest one tells when the account is free again (null: never).
  const ends = given.map(({ endsAt }) => endsAt);
  const endsAt = ends.includes(null) ? null : new Date(Math.max(...ends.map((end) => end!.getTime())));
  return {
    issued: true,
    punishments: given,
    deliver: async () => {
      await communicate(server, {
        accountId,
        content: {
          kind: "punishment-issued",
          application: rule.application,
          rule: rule.identifier,
          endsOn: endsAt === null ? null : endsAt.toISOString().slice(0, 10),
        },
        now,
      });
    },
  };
}
