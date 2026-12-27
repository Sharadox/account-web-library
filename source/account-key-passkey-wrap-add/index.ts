import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountKeyPasskeyWrapAdd } from "@sharadox/account-web-library/account-key-passkey-wrap-add/type";
import type { AccountKeyPasskeyWrap } from "@sharadox/account-web-library/account-key-read/type";
import { readCurrentAccountKey } from "@sharadox/account-web-library/account-key-read";
import { RANDOM_KEY_SHAPE, SEALED_SHAPE } from "@sharadox/account-web-library/encrypted-value-shape";
import { readOwnPasskey } from "@sharadox/account-web-library/passkey-owner";
import { inTransaction } from "@sharadox/database-web-library/transaction";

/**
 * Keeps the account key wrapped by one of the account's passkeys (its PRF output through HKDF with `salt`, done in
 * the browser), on the current generation, replacing that passkey's earlier wrap. Its PRF output wrapped the key, so
 * the passkey gives PRF: it is marked so (`passkey_prf`) if its registration didn't say. Runs in the caller's
 * transaction when given one (so its rows record the Application Account of `asActor`), or in its own.
 *
 * @example
 * await addAccountKeyPasskeyWrap(database, { accountId, passkeyId, salt, wrappedKey });
 */
export async function addAccountKeyPasskeyWrap(
  database: Kysely<AccountDatabase>,
  {
    accountId,
    passkeyId,
    salt,
    wrappedKey,
    now = Date.now(),
  }: { accountId: string; now?: number } & AccountKeyPasskeyWrap,
): Promise<AccountKeyPasskeyWrapAdd> {
  if (!RANDOM_KEY_SHAPE.safeParse(salt).success || !SEALED_SHAPE.safeParse(wrappedKey).success)
    return { added: false, reason: "invalid" };
  const current = await readCurrentAccountKey(database, { accountId });
  if (!current) return { added: false, reason: "key" };
  if (!(await readOwnPasskey(database, { accountId, passkeyId }))) return { added: false, reason: "passkey" };
  await inTransaction(database, async (transaction) => {
    await transaction
      .insertInto("account_key_passkey_wrap")
      .values({
        account_key_id: current.id,
        passkey_id: passkeyId,
        salt,
        wrapped_key: wrappedKey,
        created_at: new Date(now),
      })
      .onConflict((conflict) =>
        conflict.column("passkey_id").doUpdateSet({ account_key_id: current.id, salt, wrapped_key: wrappedKey }),
      )
      .execute();
    await transaction
      .insertInto("passkey_prf")
      .values({ passkey_id: passkeyId })
      .onConflict((conflict) => conflict.column("passkey_id").doNothing())
      .execute();
  });
  return { added: true };
}
