import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { identifierConflict } from "@sharadox/account-web-library/identifier-match";
import type { TestRule } from "@sharadox/account-web-library/test-rule/type";

/**
 * For tests: a Rule of an Application carrying one Punishment of a type (`ban` by default; any other identifier adds
 * that type to the database, to stand for the types still to come), lasting `seconds` (null, the default:
 * permanent). Answers the Rule's id and the type's id, as a `punishment` row needs them.
 *
 * @example
 * const rule = await createTestRule(database, { applicationId, identifier: "spam", seconds: 60 });
 * await database.insertInto("punishment").values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id });
 */
export async function createTestRule(
  database: Kysely<AccountDatabase>,
  {
    applicationId,
    identifier,
    type = "ban",
    seconds = null,
  }: { applicationId: string; identifier: string; type?: string; seconds?: number | null },
): Promise<TestRule> {
  await database
    .insertInto("punishment_type")
    .values({ identifier: type })
    .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
    .execute();
  const kind = await database
    .selectFrom("punishment_type")
    .select("id")
    .where("identifier", "=", type)
    .executeTakeFirstOrThrow();
  const rule = await database
    .insertInto("rule")
    .values({ application_id: applicationId, identifier })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("rule_punishment")
    .values({ rule_id: rule.id, punishment_type_id: kind.id, duration_seconds: seconds })
    .execute();
  return { id: rule.id, punishment_type_id: kind.id };
}
