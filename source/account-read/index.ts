import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountSummary } from "@sharadox/account-web-library/account-read/type";

/**
 * An account's Name, Identifier and creation date; undefined when it doesn't exist.
 *
 * @example
 * const account = await readAccount(database, { accountId: access.accountId });
 */
export async function readAccount(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<AccountSummary | undefined> {
  const row = await database
    .selectFrom("account")
    .innerJoin("account_identifier", "account_identifier.account_id", "account.id")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select(["account.id", "account.name", "account.created_at", "identifier.value"])
    .where("account.id", "=", accountId)
    .executeTakeFirst();
  return row && { id: row.id, name: row.name, identifier: row.value, createdAt: row.created_at };
}
