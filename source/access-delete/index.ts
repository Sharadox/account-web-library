import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/**
 * Deletes one of an account's Accesses: that browser is signed out, or that key stops, at once; nothing is kept.
 * Signing out is deleting the current Access.
 *
 * @example
 * await deleteAccess(database, { accountId, accessId: access.id }); // Sign Out
 */
export async function deleteAccess(
  database: Kysely<AccountDatabase>,
  { accountId, accessId }: { accountId: string; accessId: string },
): Promise<{ deleted: boolean }> {
  const result = await database
    .deleteFrom("access")
    .where("id", "=", accessId)
    .where("account_id", "=", accountId)
    .executeTakeFirst();
  return { deleted: Number(result.numDeletedRows) > 0 };
}

/**
 * Deletes every Access of an account (signing it out everywhere, stopping every key). Returns how many.
 *
 * @example
 * await deleteAllAccesses(database, { accountId });
 */
export async function deleteAllAccesses(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<number> {
  const result = await database.deleteFrom("access").where("account_id", "=", accountId).executeTakeFirst();
  return Number(result.numDeletedRows);
}
