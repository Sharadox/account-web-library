import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { isKey } from "@sharadox/account-web-library/key-check";
import type { DefinedRule, RuleDefinition, RuleDeletion } from "@sharadox/account-web-library/rule/type";

/** The longest Ban, in seconds (the column is a 32-bit integer: about 68 years). */
const LONGEST_BAN = 2 ** 31 - 1;

/**
 * Defines a public Rule of an Application and the Penalty for breaking it (only the owner), or changes it:
 * `banSeconds` undefined, the Penalty isn't a Ban; null, a permanent Ban; a number, a Ban of that many seconds.
 * Stored as a key; the words come from internationalization.
 *
 * @example
 * await defineRule(database, { actorAccountId, applicationId, key: "spam", banSeconds: 7 * 86_400 });
 */
export async function defineRule(
  database: Kysely<AccountDatabase>,
  {
    actorAccountId,
    applicationId,
    key,
    banSeconds,
  }: { actorAccountId: string; applicationId: string; key: string; banSeconds?: number | null },
): Promise<RuleDefinition> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { defined: false, reason: "owner" };
  if (!isKey(key)) return { defined: false, reason: "key-invalid" };
  if (typeof banSeconds === "number" && !(Number.isInteger(banSeconds) && banSeconds > 0 && banSeconds <= LONGEST_BAN))
    return { defined: false, reason: "ban-invalid" };
  return inTransaction(database, async (transaction): Promise<RuleDefinition> => {
    const rule = await transaction
      .insertInto("rule")
      .values({ application_id: applicationId, key })
      .onConflict((conflict) => conflict.columns(["application_id", "key"]).doUpdateSet({ key }))
      .returning("id")
      .executeTakeFirstOrThrow();
    if (banSeconds === undefined) await transaction.deleteFrom("rule_ban").where("rule_id", "=", rule.id).execute();
    else
      await transaction
        .insertInto("rule_ban")
        .values({ rule_id: rule.id, duration_seconds: banSeconds })
        .onConflict((conflict) => conflict.column("rule_id").doUpdateSet({ duration_seconds: banSeconds }))
        .execute();
    return { defined: true, ruleId: rule.id };
  });
}

/**
 * Deletes a Rule (only the owner), and with it every Penalty given for breaking it.
 *
 * @example
 * await deleteRule(database, { actorAccountId, applicationId, key: "spam" });
 */
export async function deleteRule(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId, key }: { actorAccountId: string; applicationId: string; key: string },
): Promise<RuleDeletion> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { deleted: false, reason: "owner" };
  const result = await database
    .deleteFrom("rule")
    .where("application_id", "=", applicationId)
    .where("key", "=", key)
    .executeTakeFirst();
  return result.numDeletedRows > 0n ? { deleted: true } : { deleted: false, reason: "none" };
}

/**
 * An Application's public Rules and their Penalties, by key.
 *
 * @example
 * const rules = await listRules(database, { applicationId });
 */
export async function listRules(
  database: Kysely<AccountDatabase>,
  { applicationId }: { applicationId: string },
): Promise<DefinedRule[]> {
  const rows = await database
    .selectFrom("rule")
    .leftJoin("rule_ban", "rule_ban.rule_id", "rule.id")
    .select(["rule.id", "rule.key", "rule_ban.id as ban_id", "rule_ban.duration_seconds"])
    .where("rule.application_id", "=", applicationId)
    .orderBy("rule.key")
    .execute();
  return rows.map(({ id, key, ban_id, duration_seconds }) => ({
    id,
    key,
    ban: ban_id === null ? null : { seconds: duration_seconds },
  }));
}
