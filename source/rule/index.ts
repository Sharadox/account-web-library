import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import { punishmentTypeIds } from "@sharadox/account-web-library/punishment-type";
import type { PunishmentType } from "@sharadox/account-web-library/punishment-type/type";
import type {
  DefinedRule,
  RuleDefinition,
  RuleDeletion,
  RulePunishment,
} from "@sharadox/account-web-library/rule/type";

/** The longest Punishment, in seconds (the column is a 32-bit integer: about 68 years). */
const LONGEST_PUNISHMENT = 2 ** 31 - 1;

/**
 * Defines a public Rule of an Application and the Punishments it carries (only the owner), or changes them: each
 * Punishment a type (`ban`) and how long it lasts (`seconds`; null: permanent), each type at most once. A type the
 * Rule no longer carries goes with the Punishments of that type already given. The identifier takes any form and is
 * unique without regard to case in the Application; the words come from the Application's internationalization.
 *
 * @example
 * await defineRule(database, {
 *   actorAccountId,
 *   applicationId,
 *   identifier: "spam",
 *   punishments: [{ type: "ban", seconds: 7 * 86_400 }],
 * });
 */
export async function defineRule(
  database: Kysely<AccountDatabase>,
  {
    actorAccountId,
    applicationId,
    identifier,
    punishments,
  }: { actorAccountId: string; applicationId: string; identifier: string; punishments: RulePunishment[] },
): Promise<RuleDefinition> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { defined: false, reason: "owner" };
  if (!isDefinedIdentifier(identifier)) return { defined: false, reason: "defined-identifier-invalid" };
  if (new Set(punishments.map(({ type }) => type)).size !== punishments.length)
    return { defined: false, reason: "punishment-invalid" };
  if (
    punishments.some(
      ({ seconds }) => seconds !== null && !(Number.isInteger(seconds) && seconds > 0 && seconds <= LONGEST_PUNISHMENT),
    )
  )
    return { defined: false, reason: "ban-invalid" };
  const types = await punishmentTypeIds(database);
  return inTransaction(database, async (transaction): Promise<RuleDefinition> => {
    const rule = await transaction
      .insertInto("rule")
      .values({ application_id: applicationId, identifier })
      .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doUpdateSet({ identifier }))
      .returning("id")
      .executeTakeFirstOrThrow();
    const kept = punishments.map(({ type }) => types[type]);
    await transaction
      .deleteFrom("rule_punishment")
      .where("rule_id", "=", rule.id)
      .$if(kept.length > 0, (query) => query.where("punishment_type_id", "not in", kept))
      .execute();
    for (const { type, seconds } of punishments)
      await transaction
        .insertInto("rule_punishment")
        .values({ rule_id: rule.id, punishment_type_id: types[type], duration_seconds: seconds })
        .onConflict((conflict) =>
          conflict.columns(["rule_id", "punishment_type_id"]).doUpdateSet({ duration_seconds: seconds }),
        )
        .execute();
    return { defined: true, ruleId: rule.id };
  });
}

/**
 * Deletes a Rule (only the owner), and with it every Punishment given for breaking it.
 *
 * @example
 * await deleteRule(database, { actorAccountId, applicationId, identifier: "spam" });
 */
export async function deleteRule(
  database: Kysely<AccountDatabase>,
  { actorAccountId, applicationId, identifier }: { actorAccountId: string; applicationId: string; identifier: string },
): Promise<RuleDeletion> {
  if (!(await ownedApplication(database, { accountId: actorAccountId, applicationId })))
    return { deleted: false, reason: "owner" };
  const result = await database
    .deleteFrom("rule")
    .where("application_id", "=", applicationId)
    .where(identifierIs("identifier", identifier))
    .executeTakeFirst();
  return result.numDeletedRows > 0n ? { deleted: true } : { deleted: false, reason: "none" };
}

/**
 * An Application's public Rules and the Punishments they carry, by identifier.
 *
 * @example
 * const rules = await listRules(database, { applicationId });
 */
export async function listRules(
  database: Kysely<AccountDatabase>,
  { applicationId }: { applicationId: string },
): Promise<DefinedRule[]> {
  const rules = await database
    .selectFrom("rule")
    .select(["id", "identifier"])
    .where("application_id", "=", applicationId)
    .orderBy((expression) => expression.fn("lower", ["identifier"]))
    .execute();
  const punishments = await database
    .selectFrom("rule_punishment")
    .innerJoin("rule", "rule.id", "rule_punishment.rule_id")
    .innerJoin("punishment_type", "punishment_type.id", "rule_punishment.punishment_type_id")
    .select(["rule_punishment.rule_id", "punishment_type.identifier as type", "rule_punishment.duration_seconds"])
    .where("rule.application_id", "=", applicationId)
    .orderBy("punishment_type.identifier")
    .execute();
  return rules.map(({ id, identifier }) => ({
    id,
    identifier,
    punishments: punishments
      .filter(({ rule_id }) => rule_id === id)
      .map(({ type, duration_seconds }) => ({ type: type as PunishmentType, seconds: duration_seconds })),
  }));
}
