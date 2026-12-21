import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import type { TestRule } from "@sharadox/account-web-library/test-rule/type";

/** The id of an Application's Punishment by identifier, made when missing. */
const definedId = async (
  database: Kysely<AccountDatabase>,
  table: "punishment",
  applicationId: string,
  identifier: string,
) => {
  await database
    .insertInto(table)
    .values({ application_id: applicationId, identifier })
    .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doNothing())
    .execute();
  return (
    await database
      .selectFrom(table)
      .select("id")
      .where("application_id", "=", applicationId)
      .where(identifierIs("identifier", identifier))
      .executeTakeFirstOrThrow()
  ).id;
};

/**
 * The id of the Role a test Punishment gives, made when missing: of the Punishment's identifier, or, when another
 * Application's Role has it (a Role's identifier is unique across every Application), of the Application's
 * identifier, a hyphen and the Punishment's (`shop-ban`).
 */
const punishmentRole = async (database: Kysely<AccountDatabase>, applicationId: string, punishment: string) => {
  const own = await database
    .selectFrom("role")
    .select(["id", "application_id"])
    .where(identifierIs("identifier", punishment))
    .executeTakeFirst();
  if (own?.application_id === applicationId) return own.id;
  const { identifier: application } = await database
    .selectFrom("application")
    .select("identifier")
    .where("id", "=", applicationId)
    .executeTakeFirstOrThrow();
  const identifier = own ? `${application}-${punishment}` : punishment;
  await database
    .insertInto("role")
    .values({ application_id: applicationId, identifier })
    .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
    .execute();
  return (
    await database
      .selectFrom("role")
      .select("id")
      .where("application_id", "=", applicationId)
      .where(identifierIs("identifier", identifier))
      .executeTakeFirstOrThrow()
  ).id;
};

/**
 * For tests: a Rule of an Application carrying one Punishment (`ban` by default), which gives a Role of the same
 * identifier (`<application>-<punishment>` when another Application's Role has it; both made when missing), lasting `seconds` (null, the default: permanent).
 *
 * @example
 * const rule = await createTestRule(database, { applicationId, identifier: "spam", seconds: 60 });
 */
export async function createTestRule(
  database: Kysely<AccountDatabase>,
  {
    applicationId,
    identifier,
    punishment = "ban",
    seconds = null,
  }: { applicationId: string; identifier: string; punishment?: string; seconds?: number | null },
): Promise<TestRule> {
  const punishmentId = await definedId(database, "punishment", applicationId, punishment);
  const roleId = await punishmentRole(database, applicationId, punishment);
  await database
    .insertInto("punishment_role")
    .values({ punishment_id: punishmentId, role_id: roleId })
    .onConflict((conflict) => conflict.columns(["punishment_id", "role_id"]).doNothing())
    .execute();
  const rule = await database
    .insertInto("rule")
    .values({ application_id: applicationId, identifier })
    .returning("id")
    .executeTakeFirstOrThrow();
  const link = await database
    .insertInto("rule_punishment")
    .values({ rule_id: rule.id, punishment_id: punishmentId })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (seconds !== null)
    await database.insertInto("rule_punishment_duration").values({ rule_punishment_id: link.id, seconds }).execute();
  return { id: rule.id, punishmentId, roleId };
}

/**
 * For tests: an issued Punishment of a test Rule, held by Identifiers and Contacts, made at `createdAt` and ending at
 * `endsAt` (null, the default: permanent). Answers its id.
 *
 * @example
 * const issuedPunishmentId = await issueTestPunishment(database, { rule, identifierIds: [ana.identifierId] });
 */
export async function issueTestPunishment(
  database: Kysely<AccountDatabase>,
  {
    rule,
    identifierIds = [],
    contactIds = [],
    createdAt,
    endsAt = null,
  }: { rule: TestRule; identifierIds?: string[]; contactIds?: string[]; createdAt?: Date; endsAt?: Date | null },
): Promise<string> {
  // Issued before it ends (an end comes after the issue), unless said.
  const issuedAt = createdAt ?? (endsAt ? new Date(Math.min(Date.now(), endsAt.getTime() - 1)) : undefined);
  const { id } = await database
    .insertInto("issued_punishment")
    .values({ rule_id: rule.id, punishment_id: rule.punishmentId, ...(issuedAt ? { created_at: issuedAt } : {}) })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (endsAt)
    await database.insertInto("issued_punishment_end").values({ issued_punishment_id: id, ends_at: endsAt }).execute();
  for (const identifierId of identifierIds)
    await database
      .insertInto("issued_punishment_identifier")
      .values({ issued_punishment_id: id, identifier_id: identifierId })
      .execute();
  for (const contactId of contactIds)
    await database
      .insertInto("issued_punishment_contact")
      .values({ issued_punishment_id: id, contact_id: contactId })
      .execute();
  return id;
}
