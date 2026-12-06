import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/**
 * Makes one of an account's Authentication Methods Required (proven at every Authentication) or not. Answers whether
 * it changed anything (not for another account's method).
 *
 * @example
 * await setAuthenticationMethodRequired(database, { accountId, authenticationMethodId, required: true });
 */
export async function setAuthenticationMethodRequired(
  database: Kysely<AccountDatabase>,
  {
    accountId,
    authenticationMethodId,
    required,
  }: { accountId: string; authenticationMethodId: string; required: boolean },
): Promise<{ changed: boolean }> {
  const result = await database
    .updateTable("authentication_method")
    .set({ required })
    .where("id", "=", authenticationMethodId)
    .where("account_id", "=", accountId)
    .executeTakeFirst();
  return { changed: Number(result.numUpdatedRows) > 0 };
}
