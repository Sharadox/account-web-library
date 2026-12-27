import type { Kysely } from "kysely";
import { z } from "zod";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountKeyCreate, AccountKeyCreated } from "@sharadox/account-web-library/account-key-create/type";
import { PUBLIC_KEY_SHAPE, RANDOM_KEY_SHAPE, SEALED_SHAPE } from "@sharadox/account-web-library/encrypted-value-shape";
import { readOwnPasskey } from "@sharadox/account-web-library/passkey-owner";
import { inTransaction } from "@sharadox/database-web-library/transaction";

const SETUP_SHAPE = z.object({
  encryptionPublicKey: PUBLIC_KEY_SHAPE,
  signingPublicKey: PUBLIC_KEY_SHAPE,
  privateKeyCiphertext: SEALED_SHAPE,
  recoveryWrappedKey: SEALED_SHAPE,
  passkeyWrap: z.object({ passkeyId: z.string(), salt: RANDOM_KEY_SHAPE, wrappedKey: SEALED_SHAPE }).optional(),
});

/**
 * Sets up an account's encryption, all at once: its first generation of keys (public keys, private keys sealed under
 * the account key), the recovery phrase's wrap (required) and, when given, the wrap of the passkey just used (one of
 * the account's, giving PRF). Values are checked for their shape only: the server can't open them. A second setup is
 * refused (`exists`): new generations come from a rotation. Runs in the caller's transaction when given one (so its
 * rows record the Application Account of `asActor`), or in its own.
 *
 * @example
 * const result = await createAccountKey(database, { accountId, encryptionPublicKey, signingPublicKey, privateKeyCiphertext, recoveryWrappedKey, passkeyWrap });
 */
export async function createAccountKey(
  database: Kysely<AccountDatabase>,
  { accountId, now = Date.now(), ...input }: AccountKeyCreate,
): Promise<AccountKeyCreated> {
  const parsed = SETUP_SHAPE.safeParse(input);
  if (!parsed.success) return { created: false, reason: "invalid" };
  const setup = parsed.data;
  if (setup.passkeyWrap && !(await readOwnPasskey(database, { accountId, ...setup.passkeyWrap }))?.prf)
    return { created: false, reason: "passkey" };
  // In the caller's transaction when there is one (asActor), so its rows record who acted.
  return inTransaction(database, async (transaction): Promise<AccountKeyCreated> => {
    const key = await transaction
      .insertInto("account_key")
      .values({
        account_id: accountId,
        generation: 1,
        encryption_public_key: setup.encryptionPublicKey,
        signing_public_key: setup.signingPublicKey,
        private_key_ciphertext: setup.privateKeyCiphertext,
        created_at: new Date(now),
      })
      // The first generation is made once (the unique account and generation, also between two setups at once),
      // without an error that would end a caller's transaction.
      .onConflict((conflict) => conflict.constraint("account_key_generation_key").doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!key) return { created: false, reason: "exists" };
    await transaction
      .insertInto("account_key_recovery_wrap")
      .values({ account_key_id: key.id, wrapped_key: setup.recoveryWrappedKey, created_at: new Date(now) })
      .execute();
    if (setup.passkeyWrap)
      await transaction
        .insertInto("account_key_passkey_wrap")
        .values({
          account_key_id: key.id,
          passkey_id: setup.passkeyWrap.passkeyId,
          salt: setup.passkeyWrap.salt,
          wrapped_key: setup.passkeyWrap.wrappedKey,
          created_at: new Date(now),
        })
        .execute();
    return { created: true, accountKeyId: key.id, generation: 1 };
  });
}
