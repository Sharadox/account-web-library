import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/**
 * Makes one of an account's Authentication Methods Required (proven at every Authentication: a
 * `required_authentication_method` row) or not. Answers whether it is the account's method (another account's is left
 * alone).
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
  const method = await database
    .selectFrom("authentication_method")
    .select("id")
    .where("id", "=", authenticationMethodId)
    .where("account_id", "=", accountId)
    .executeTakeFirst();
  if (!method) return { changed: false };
  if (required)
    await database
      .insertInto("required_authentication_method")
      .values({ authentication_method_id: method.id })
      .onConflict((conflict) => conflict.column("authentication_method_id").doNothing())
      .execute();
  else
    await database
      .deleteFrom("required_authentication_method")
      .where("authentication_method_id", "=", method.id)
      .execute();
  return { changed: true };
}
