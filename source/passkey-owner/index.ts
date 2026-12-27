import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * One of the account's own passkeys, saying whether it gives PRF; undefined for another account's or an unknown id.
 *
 * @example
 * const passkey = await readOwnPasskey(database, { accountId, passkeyId }); // { prf: true }
 */
export async function readOwnPasskey(
  database: Kysely<AccountDatabase>,
  { accountId, passkeyId }: { accountId: string; passkeyId: string },
): Promise<{ prf: boolean } | undefined> {
  if (!isUuid(passkeyId)) return undefined;
  const row = await database
    .selectFrom("passkey")
    .innerJoin(
      "device_authentication_method",
      "device_authentication_method.id",
      "passkey.device_authentication_method_id",
    )
    .innerJoin(
      "authentication_method",
      "authentication_method.id",
      "device_authentication_method.authentication_method_id",
    )
    .leftJoin("passkey_prf", "passkey_prf.passkey_id", "passkey.id")
    .select("passkey_prf.id as prf")
    .where("passkey.id", "=", passkeyId)
    .where("authentication_method.account_id", "=", accountId)
    .executeTakeFirst();
  return row && { prf: row.prf !== null };
}
