import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountPublicKeyById } from "@sharadox/account-web-library/account-public-key-batch-read/type";

/** The most accounts one call reads (different ids): a folder's members, never the whole account table. */
export const ACCOUNT_PUBLIC_KEY_BATCH_MAXIMUM = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The current public keys (newest generation) of the accounts with these ids, in one query, by account id: the folder
 * servers' `readPublicKeys` for the members a folder already names. Accounts without keys, unknown ids and malformed
 * ones are left out. No rate limit, unlike `readAccountPublicKey`: public keys are public, and the ids come from the
 * folder's own members, so nothing is enumerated (the limit stays on lookups by Identifier, which could walk them).
 * At most `ACCOUNT_PUBLIC_KEY_BATCH_MAXIMUM` different ids per call (more throws a `RangeError`). The Identifier is
 * not returned: it is encrypted (`identifier.value_ciphertext`) and a folder needs only the id and the keys.
 *
 * @example
 * const keys = await readAccountPublicKeysById(database, members.map(({ accountId }) => accountId));
 * keys.get(accountId)?.encryptionPublicKey; // wrap the folder key to it
 */
export async function readAccountPublicKeysById(
  database: Kysely<AccountDatabase>,
  accountIds: readonly string[],
): Promise<Map<string, AccountPublicKeyById>> {
  const ids = [...new Set(accountIds)];
  if (ids.length > ACCOUNT_PUBLIC_KEY_BATCH_MAXIMUM)
    throw new RangeError(`at most ${ACCOUNT_PUBLIC_KEY_BATCH_MAXIMUM} accounts' public keys are read at once`);
  const valid = ids.filter((id) => UUID.test(id));
  if (valid.length === 0) return new Map();
  const rows = await database
    .selectFrom("account_key")
    .distinctOn("account_id")
    .select(["account_id", "generation", "encryption_public_key", "signing_public_key"])
    .where("account_id", "in", valid)
    .orderBy("account_id")
    .orderBy("generation", "desc")
    .execute();
  return new Map(
    rows.map((row) => [
      row.account_id,
      {
        accountId: row.account_id,
        generation: row.generation,
        encryptionPublicKey: row.encryption_public_key,
        signingPublicKey: row.signing_public_key,
      },
    ]),
  );
}
