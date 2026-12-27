import { limitRate } from "@sharadox/protection-web-library/rate-limit";
import type { TokenBucketRule } from "@sharadox/protection-web-library/token-bucket/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { AccountPublicKeyRead } from "@sharadox/account-web-library/account-public-key-read/type";
import { identifierValueIndex } from "@sharadox/account-web-library/identifier-value-field";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";

/** How many public keys one signed-in account may look up: 60 at once, then one a second. */
export const PUBLIC_KEY_READ_LIMIT: TokenBucketRule = { capacity: 60, refillPerSecond: 1 };

/**
 * The current public keys of the account holding an Identifier (without regard to case), for a signed-in account
 * (`accountId`, the caller) about to share with it, which shows their fingerprint to compare. An Identifier nobody
 * holds and an account that hasn't set up encryption both give `null`. Each caller may look up `rule` many
 * (`PUBLIC_KEY_READ_LIMIT`), so nobody walks the Identifiers.
 *
 * @example
 * const read = await readAccountPublicKey(server, { accountId: caller.accountId, identifier: "ana" });
 * if (read.allowed && read.publicKey) // wrap the folder key to read.publicKey.encryptionPublicKey
 */
export async function readAccountPublicKey(
  server: AccountServer,
  {
    accountId,
    identifier,
    rule = PUBLIC_KEY_READ_LIMIT,
    now = Date.now(),
  }: { accountId: string; identifier: string; rule?: TokenBucketRule; now?: number },
): Promise<AccountPublicKeyRead> {
  const limit = await limitRate(server.database, [{ key: `public-key-read:${accountId}`, rule }], {
    secret: deriveSecret(server.secret, "rate-limit"),
    now,
  });
  if (!limit.allowed) return { allowed: false, retryAfterSeconds: limit.retryAfterSeconds };
  const row = await server.database
    .selectFrom("identifier")
    .innerJoin("account_identifier", "account_identifier.identifier_id", "identifier.id")
    .innerJoin("account_key", "account_key.account_id", "account_identifier.account_id")
    .select(["account_key.generation", "account_key.encryption_public_key", "account_key.signing_public_key"])
    .where("identifier.value_index", "=", await identifierValueIndex(server.keyring, identifier))
    .orderBy("account_key.generation", "desc")
    .limit(1)
    .executeTakeFirst();
  return {
    allowed: true,
    publicKey: row
      ? {
          generation: row.generation,
          encryptionPublicKey: row.encryption_public_key,
          signingPublicKey: row.signing_public_key,
        }
      : null,
  };
}
