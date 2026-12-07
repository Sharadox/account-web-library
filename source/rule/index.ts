import { sql, type Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { ApplicationActor } from "@sharadox/account-web-library/role/type";
import type {
  DefinedRule,
  RuleDefine,
  RuleDelete,
  RulePunishment,
  RulePunishmentDelete,
  RulePunishmentSet,
} from "@sharadox/account-web-library/rule/type";
import { readPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/** No id: a list that must not be empty for `in`. */
const NO_ID = "00000000-0000-7000-8000-000000000000";

/** The longest Punishment, in seconds (the column is a 32-bit integer: about 68 years). */
const LONGEST_PUNISHMENT = 2 ** 31 - 1;

const validDuration = (seconds: number | null) =>
  seconds === null || (Number.isInteger(seconds) && seconds > 0 && seconds <= LONGEST_PUNISHMENT);

const owns = async (database: Kysely<AccountDatabase>, { actorAccountId, applicationId }: ApplicationActor) =>
  (await ownedApplication(database, { accountId: actorAccountId, applicationId })) !== undefined;

const definedId = async (
  database: Kysely<AccountDatabase>,
  table: "punishment" | "rule",
  applicationId: string,
  identifier: string,
) =>
  (
    await database
      .selectFrom(table)
      .select("id")
      .where("application_id", "=", applicationId)
      .where(identifierIs("identifier", identifier))
      .executeTakeFirst()
  )?.id;

/** Links a Rule to a Punishment with its duration (no duration row: permanent), replacing the one it had. */
const linkPunishment = async (
  database: Kysely<AccountDatabase>,
  { ruleId, punishmentId, seconds }: { ruleId: string; punishmentId: string; seconds: number | null },
) =>
  inTransaction(database, async (transaction) => {
    await transaction
      .insertInto("rule_punishment")
      .values({ rule_id: ruleId, punishment_id: punishmentId })
      .onConflict((conflict) => conflict.columns(["rule_id", "punishment_id"]).doNothing())
      .execute();
    const { id } = await transaction
      .selectFrom("rule_punishment")
      .select("id")
      .where("rule_id", "=", ruleId)
      .where("punishment_id", "=", punishmentId)
      .executeTakeFirstOrThrow();
    if (seconds === null)
      await transaction.deleteFrom("rule_punishment_duration").where("rule_punishment_id", "=", id).execute();
    else
      await transaction
        .insertInto("rule_punishment_duration")
        .values({ rule_punishment_id: id, seconds })
        .onConflict((conflict) => conflict.column("rule_punishment_id").doUpdateSet({ seconds }))
        .execute();
  });

/**
 * Defines a public Rule of an Application (only the owner), and when `punishments` is given sets exactly the
 * Punishments it carries, each the Application's own (by identifier) with how long it lasts once issued (`seconds`;
 * null: permanent), each at most once. The identifier takes any form and is unique without regard to case in the
 * Application; the words come from the Application's internationalization.
 *
 * @example
 * await defineRule(database, {
 *   actorAccountId,
 *   applicationId,
 *   identifier: "spam",
 *   punishments: [{ identifier: "ban", seconds: 7 * 86_400 }],
 * });
 */
export async function defineRule(
  database: Kysely<AccountDatabase>,
  { identifier, punishments, ...actor }: ApplicationActor & { identifier: string; punishments?: RulePunishment[] },
): Promise<RuleDefine> {
  if (!(await owns(database, actor))) return { defined: false, reason: "owner" };
  if (!isDefinedIdentifier(identifier)) return { defined: false, reason: "defined-identifier-invalid" };
  const given = punishments ?? [];
  if (new Set(given.map((punishment) => punishment.identifier.toLowerCase())).size !== given.length)
    return { defined: false, reason: "punishment-invalid" };
  if (!given.every(({ seconds }) => validDuration(seconds))) return { defined: false, reason: "duration-invalid" };
  const punishmentIds: string[] = [];
  for (const punishment of given) {
    const id = await definedId(database, "punishment", actor.applicationId, punishment.identifier);
    if (!id) return { defined: false, reason: "punishment-invalid" };
    punishmentIds.push(id);
  }
  return inTransaction(database, async (transaction): Promise<RuleDefine> => {
    const rule = await transaction
      .insertInto("rule")
      .values({ application_id: actor.applicationId, identifier })
      .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doUpdateSet({ identifier }))
      .returning("id")
      .executeTakeFirstOrThrow();
    if (punishments) {
      await transaction
        .deleteFrom("rule_punishment")
        .where("rule_id", "=", rule.id)
        .$if(punishmentIds.length > 0, (query) => query.where("punishment_id", "not in", punishmentIds))
        .execute();
      for (const [index, punishmentId] of punishmentIds.entries())
        await linkPunishment(transaction, { ruleId: rule.id, punishmentId, seconds: given[index]!.seconds });
    }
    return { defined: true, ruleId: rule.id };
  });
}

/**
 * Makes a Rule carry a Punishment of the same Application, lasting `seconds` once issued (null: permanent), or
 * changes how long (only the owner).
 *
 * @example
 * await setRulePunishment(database, { actorAccountId, applicationId, ruleIdentifier: "spam", punishmentIdentifier: "ban", seconds: 86_400 });
 */
export async function setRulePunishment(
  database: Kysely<AccountDatabase>,
  {
    ruleIdentifier,
    punishmentIdentifier,
    seconds,
    ...actor
  }: ApplicationActor & { ruleIdentifier: string; punishmentIdentifier: string; seconds: number | null },
): Promise<RulePunishmentSet> {
  if (!(await owns(database, actor))) return { set: false, reason: "owner" };
  if (!validDuration(seconds)) return { set: false, reason: "duration-invalid" };
  const ruleId = await definedId(database, "rule", actor.applicationId, ruleIdentifier);
  const punishmentId = await definedId(database, "punishment", actor.applicationId, punishmentIdentifier);
  if (!ruleId || !punishmentId) return { set: false, reason: "none" };
  await linkPunishment(database, { ruleId, punishmentId, seconds });
  return { set: true };
}

/**
 * Makes a Rule stop carrying a Punishment (only the owner); the Punishments already issued stay.
 *
 * @example
 * await deleteRulePunishment(database, { actorAccountId, applicationId, ruleIdentifier: "spam", punishmentIdentifier: "ban" });
 */
export async function deleteRulePunishment(
  database: Kysely<AccountDatabase>,
  {
    ruleIdentifier,
    punishmentIdentifier,
    ...actor
  }: ApplicationActor & { ruleIdentifier: string; punishmentIdentifier: string },
): Promise<RulePunishmentDelete> {
  if (!(await owns(database, actor))) return { deleted: false, reason: "owner" };
  const ruleId = await definedId(database, "rule", actor.applicationId, ruleIdentifier);
  const punishmentId = await definedId(database, "punishment", actor.applicationId, punishmentIdentifier);
  if (!ruleId || !punishmentId) return { deleted: false, reason: "none" };
  const result = await database
    .deleteFrom("rule_punishment")
    .where("rule_id", "=", ruleId)
    .where("punishment_id", "=", punishmentId)
    .executeTakeFirst();
  return result.numDeletedRows > 0n ? { deleted: true } : { deleted: false, reason: "none" };
}

/**
 * Deletes a Rule (only the owner), and with it every Punishment issued for breaking it.
 *
 * @example
 * await deleteRule(database, { actorAccountId, applicationId, identifier: "spam" });
 */
export async function deleteRule(
  database: Kysely<AccountDatabase>,
  { identifier, ...actor }: ApplicationActor & { identifier: string },
): Promise<RuleDelete> {
  if (!(await owns(database, actor))) return { deleted: false, reason: "owner" };
  const result = await database
    .deleteFrom("rule")
    .where("application_id", "=", actor.applicationId)
    .where(identifierIs("identifier", identifier))
    .executeTakeFirst();
  return result.numDeletedRows > 0n ? { deleted: true } : { deleted: false, reason: "none" };
}

/**
 * An Application's public Rules and the Punishments they carry, by identifier, each with its duration.
 * A page at a time: 100 unless `limit` asks for fewer (never more), after `cursor` (the previous page's `nextCursor`).
 *
 * @example
 * const rules = await listRules(database, { applicationId }); // [{ id, identifier: "spam", punishments: [{ identifier: "ban", seconds: 86400 }] }]
 */
export async function listRules(
  database: Kysely<AccountDatabase>,
  { applicationId, ...page }: { applicationId: string } & PageInput,
): Promise<Page<DefinedRule>> {
  const { items: rules, nextCursor } = await readPage(
    database.selectFrom("rule").select(["id", "identifier"]).where("application_id", "=", applicationId),
    [
      { expression: sql`lower(identifier)`, direction: "asc", type: "text" },
      { expression: sql.ref("id"), direction: "asc", type: "uuid" },
    ],
    page,
  );
  const punishments = await database
    .selectFrom("rule_punishment")
    .innerJoin("rule", "rule.id", "rule_punishment.rule_id")
    .innerJoin("punishment", "punishment.id", "rule_punishment.punishment_id")
    .leftJoin("rule_punishment_duration", "rule_punishment_duration.rule_punishment_id", "rule_punishment.id")
    .select(["rule_punishment.rule_id", "punishment.identifier", "rule_punishment_duration.seconds"])
    .where("rule.application_id", "=", applicationId)
    .where("rule.id", "in", [...rules.map(({ id }) => id), NO_ID])
    .orderBy((expression) => expression.fn("lower", ["punishment.identifier"]))
    .execute();
  const items = rules.map(({ id, identifier }) => ({
    id,
    identifier,
    punishments: punishments
      .filter(({ rule_id }) => rule_id === id)
      .map((punishment) => ({ identifier: punishment.identifier, seconds: punishment.seconds })),
  }));
  return { items, nextCursor };
}
