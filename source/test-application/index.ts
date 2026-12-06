import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";

/**
 * For tests: an Application row owned by an account (`example` by default, the test server's own identifier), with
 * nothing else in it, made once (asking again for the same identifier answers the same row). Answers its id.
 *
 * @example
 * const applicationId = await createTestApplication(database, ana.accountId);
 */
export async function createTestApplication(
  database: Kysely<AccountDatabase>,
  ownerAccountId: string,
  identifier = "example",
): Promise<string> {
  await database
    .insertInto("application")
    .values({ identifier, owner_account_id: ownerAccountId })
    .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
    .execute();
  const { id } = await database
    .selectFrom("application")
    .select("id")
    .where(identifierIs("identifier", identifier))
    .executeTakeFirstOrThrow();
  return id;
}

/**
 * For tests: an account's Application Account in an Application (as using it makes one), made once.
 *
 * @example
 * await joinTestApplication(database, { accountId: ana.accountId, applicationId });
 */
export async function joinTestApplication(
  database: Kysely<AccountDatabase>,
  { accountId, applicationId }: { accountId: string; applicationId: string },
): Promise<void> {
  await database
    .insertInto("application_account")
    .values({ account_id: accountId, application_id: applicationId })
    .onConflict((conflict) => conflict.columns(["account_id", "application_id"]).doNothing())
    .execute();
}
