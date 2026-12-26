import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/**
 * Removes one of the account's Authenticator Applications (never a Contact method: those go with their Contact, see
 * `removeContact`). Ask for an Authentication first.
 *
 * @example
 * await removeAuthenticatorApplication(database, { accountId, authenticationMethodId });
 */
export async function removeAuthenticatorApplication(
  database: Kysely<AccountDatabase>,
  { accountId, authenticationMethodId }: { accountId: string; authenticationMethodId: string },
): Promise<{ removed: boolean }> {
  const result = await database
    .deleteFrom("authentication_method")
    .where("id", "=", authenticationMethodId)
    .where("account_id", "=", accountId)
    .where(({ exists, selectFrom }) =>
      exists(
        selectFrom("device_authentication_method")
          .select("id")
          .where("authentication_method_id", "=", authenticationMethodId),
      ),
    )
    .executeTakeFirst();
  return { removed: Number(result.numDeletedRows) > 0 };
}
