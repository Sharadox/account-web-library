import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { readCurrentAccountKey } from "@sharadox/account-web-library/account-key-read";
import type { EncryptionState } from "@sharadox/account-web-library/encryption-state-read/type";
import { listPasskeys } from "@sharadox/account-web-library/passkey-list";

/**
 * What the Encryption area of Account Settings shows, read on the server: whether the account's end-to-end
 * encryption is set up, its generation, when its recovery phrase was made (again), and each passkey (the newest 100)
 * with whether its device gives PRF and whether it opens the data (holds a wrap of the current account key). Nothing
 * in it opens anything: the keys stay wrapped (see `readAccountKey` for the client's unlock).
 *
 * @example
 * const state = await readEncryptionState(database, { accountId }); // { setUp: true, generation: 1, … }
 */
export async function readEncryptionState(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<EncryptionState> {
  const [current, { items }] = await Promise.all([
    readCurrentAccountKey(database, { accountId }),
    listPasskeys(database, { accountId }),
  ]);
  const recovery = current
    ? await database
        .selectFrom("account_key_recovery_wrap")
        .select(["created_at", "last_updated_at"])
        .where("account_key_id", "=", current.id)
        .executeTakeFirst()
    : undefined;
  const wrapped = new Set(
    current
      ? (
          await database
            .selectFrom("account_key_passkey_wrap")
            .select("passkey_id")
            .where("account_key_id", "=", current.id)
            .execute()
        ).map(({ passkey_id }) => passkey_id)
      : [],
  );
  return {
    accountId,
    setUp: current !== undefined,
    generation: current?.generation ?? null,
    recoveryPhraseMadeAt: recovery ? (recovery.last_updated_at ?? recovery.created_at) : null,
    passkeys: items.map(({ passkeyId, authenticationMethodId, createdAt, prf }) => ({
      passkeyId,
      authenticationMethodId,
      createdAt,
      prf,
      opensData: wrapped.has(passkeyId),
    })),
  };
}
