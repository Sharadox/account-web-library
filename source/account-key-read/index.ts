import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountKey } from "@sharadox/account-web-library/account-key-read/type";

/**
 * The id and generation of the account's current keys (the newest generation), or undefined before the setup.
 *
 * @example
 * const current = await readCurrentAccountKey(database, { accountId }); // { id, generation: 1 }
 */
export function readCurrentAccountKey(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<{ id: string; generation: number } | undefined> {
  return database
    .selectFrom("account_key")
    .select(["id", "generation"])
    .where("account_id", "=", accountId)
    .orderBy("generation", "desc")
    .limit(1)
    .executeTakeFirst();
}

/**
 * The account's current keys, with its recovery wrap and its passkeys' wraps (by passkey, oldest first), for its own
 * client to unlock; undefined while encryption isn't set up. The server can't open any of it.
 *
 * @example
 * const key = await readAccountKey(database, { accountId });
 * if (!key) // offer Set Up Encryption
 */
export async function readAccountKey(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<AccountKey | undefined> {
  const current = await readCurrentAccountKey(database, { accountId });
  if (!current) return undefined;
  const row = await database
    .selectFrom("account_key")
    .leftJoin("account_key_recovery_wrap", "account_key_recovery_wrap.account_key_id", "account_key.id")
    .select([
      "account_key.encryption_public_key",
      "account_key.signing_public_key",
      "account_key.private_key_ciphertext",
      "account_key_recovery_wrap.wrapped_key",
    ])
    .where("account_key.id", "=", current.id)
    .executeTakeFirstOrThrow();
  const wraps = await database
    .selectFrom("account_key_passkey_wrap")
    .select(["passkey_id", "salt", "wrapped_key"])
    .where("account_key_id", "=", current.id)
    .orderBy("passkey_id")
    .execute();
  return {
    accountKeyId: current.id,
    generation: current.generation,
    encryptionPublicKey: row.encryption_public_key,
    signingPublicKey: row.signing_public_key,
    privateKeyCiphertext: row.private_key_ciphertext,
    recoveryWrappedKey: row.wrapped_key,
    passkeyWraps: wraps.map((wrap) => ({ passkeyId: wrap.passkey_id, salt: wrap.salt, wrappedKey: wrap.wrapped_key })),
  };
}
