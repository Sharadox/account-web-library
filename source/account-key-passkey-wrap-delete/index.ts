import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Deletes a passkey's wrap of the account's key: the passkey still signs in, but no longer opens the encrypted data.
 * Only one of the account's own passkeys.
 *
 * @example
 * await deleteAccountKeyPasskeyWrap(database, { accountId, passkeyId });
 */
export async function deleteAccountKeyPasskeyWrap(
  database: Kysely<AccountDatabase>,
  { accountId, passkeyId }: { accountId: string; passkeyId: string },
): Promise<{ deleted: boolean }> {
  if (!isUuid(passkeyId)) return { deleted: false };
  const result = await database
    .deleteFrom("account_key_passkey_wrap")
    .where("passkey_id", "=", passkeyId)
    .where("account_key_id", "in", (query) =>
      query.selectFrom("account_key").select("id").where("account_id", "=", accountId),
    )
    .executeTakeFirst();
  return { deleted: Number(result.numDeletedRows) > 0 };
}
