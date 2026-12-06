import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import type { PenaltyIssue, PenaltyIssueResult } from "@sharadox/account-web-library/penalty-issue/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Gives an account a Penalty for breaking a Rule (only the owner of the Rule's Application), attached to the
 * account's Identifier and to every one of its Contacts (not to the account), so deleting the account doesn't
 * escape it. A Rule with a Ban bans for its duration (or permanently); another Penalty ends when the issuer says.
 * Accesses stay: a banned account still signs in, to its one screen.
 *
 * @example
 * await issuePenalty(database, { actorAccountId, ruleId, accountId });
 */
export async function issuePenalty(
  database: Kysely<AccountDatabase>,
  { actorAccountId, ruleId, accountId, endsAt, now = Date.now() }: PenaltyIssue,
): Promise<PenaltyIssueResult> {
  if (!isUuid(ruleId) || !isUuid(accountId)) return { issued: false, reason: "none" };
  const rule = await database
    .selectFrom("rule")
    .innerJoin("application", "application.id", "rule.application_id")
    .leftJoin("rule_ban", "rule_ban.rule_id", "rule.id")
    .select(["application.owner_account_id", "rule_ban.id as ban_id", "rule_ban.duration_seconds"])
    .where("rule.id", "=", ruleId)
    .executeTakeFirst();
  if (!rule) return { issued: false, reason: "none" };
  if (rule.owner_account_id !== actorAccountId) return { issued: false, reason: "owner" };
  let ends: Date | null;
  if (rule.ban_id !== null) ends = rule.duration_seconds === null ? null : new Date(now + rule.duration_seconds * 1000);
  else {
    ends = endsAt ?? null;
    if (ends !== null && ends.getTime() <= now) return { issued: false, reason: "ends-invalid" };
  }
  return inTransaction(database, async (transaction): Promise<PenaltyIssueResult> => {
    const identifier = await transaction
      .selectFrom("account_identifier")
      .select("identifier_id")
      .where("account_id", "=", accountId)
      .executeTakeFirst();
    if (!identifier) return { issued: false, reason: "none" };
    const contacts = await transaction
      .selectFrom("account_contact")
      .select("contact_id")
      .where("account_id", "=", accountId)
      .execute();
    const penalty = await transaction
      .insertInto("penalty")
      .values({ rule_id: ruleId, created_at: new Date(now), ends_at: ends })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("penalty_identifier")
      .values({ penalty_id: penalty.id, identifier_id: identifier.identifier_id })
      .execute();
    await transaction
      .insertInto("penalty_contact")
      .values(contacts.map(({ contact_id }) => ({ penalty_id: penalty.id, contact_id })))
      .execute();
    return { issued: true, penaltyId: penalty.id, endsAt: ends };
  });
}
