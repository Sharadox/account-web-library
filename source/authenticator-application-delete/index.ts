import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/**
 * Removes one of the account's Authenticator Applications (never a Contact method: those go with their Contact, see
 * `removeContact`; never a passkey: see `deletePasskey`). Ask for an Authentication first.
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
          .innerJoin(
            "authenticator_application",
            "authenticator_application.device_authentication_method_id",
            "device_authentication_method.id",
          )
          .select("device_authentication_method.id")
          .where("device_authentication_method.authentication_method_id", "=", authenticationMethodId),
      ),
    )
    .executeTakeFirst();
  return { removed: Number(result.numDeletedRows) > 0 };
}
