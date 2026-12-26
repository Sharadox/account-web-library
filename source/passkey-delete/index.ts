import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/**
 * Deletes one of the account's passkeys: its Authentication Method, and with it its Device, its PRF and transports,
 * and its wrap of the account key (the account's data stays open with the recovery phrase and its other passkeys).
 * Never a Contact method or another account's. The account always keeps a Contact Authentication Method (the
 * database requires one), so a passkey is never the last way in. Ask for an Authentication first.
 *
 * @example
 * await deletePasskey(database, { accountId, authenticationMethodId });
 */
export async function deletePasskey(
  database: Kysely<AccountDatabase>,
  { accountId, authenticationMethodId }: { accountId: string; authenticationMethodId: string },
): Promise<{ deleted: boolean }> {
  const result = await database
    .deleteFrom("authentication_method")
    .where("id", "=", authenticationMethodId)
    .where("account_id", "=", accountId)
    .where(({ exists, selectFrom }) =>
      exists(
        selectFrom("device_authentication_method")
          .innerJoin("passkey", "passkey.device_authentication_method_id", "device_authentication_method.id")
          .select("passkey.id")
          .where("device_authentication_method.authentication_method_id", "=", authenticationMethodId),
      ),
    )
    .executeTakeFirst();
  return { deleted: Number(result.numDeletedRows) > 0 };
}
