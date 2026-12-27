import { limitRate } from "@sharadox/protection-web-library/rate-limit";
import { decodeBase64Url } from "@sharadox/end-to-end-encryption-web-library/base-64-url";
import { fingerprint } from "@sharadox/end-to-end-encryption-web-library/fingerprint";
import { accountLimits } from "@sharadox/account-web-library/account-server";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type {
  AccountPublicKey,
  AccountPublicKeyLookup,
  AccountPublicKeyRead,
} from "@sharadox/account-web-library/account-public-key-read/type";
import { decryptIdentifierValue, identifierValueIndex } from "@sharadox/account-web-library/identifier-value-field";
import { deriveSecret } from "@sharadox/account-web-library/secret-derive";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The current public keys of one account, by its Identifier (without regard to case, through its blind index) or by
 * its id, with its Identifier (decrypted with the server's keyring) and the keys' fingerprint (end-to-end-encryption-
 * web-library's own `fingerprint`), or null for nobody, a malformed id or an account without keys, alike. Never its
 * Name. No limit: for the caller's own keys, or behind `readAccountPublicKey`'s.
 *
 * @example
 * const own = await findAccountPublicKey(server, { account: access.accountId });
 */
export async function findAccountPublicKey(
  server: AccountServer,
  lookup: AccountPublicKeyLookup,
): Promise<AccountPublicKey | null> {
  if ("account" in lookup && !UUID.test(lookup.account)) return null;
  const query = server.database
    .selectFrom("identifier")
    .innerJoin("account_identifier", "account_identifier.identifier_id", "identifier.id")
    .innerJoin("account_key", "account_key.account_id", "account_identifier.account_id")
    .select([
      "account_key.account_id",
      "identifier.value_ciphertext",
      "account_key.generation",
      "account_key.encryption_public_key",
      "account_key.signing_public_key",
    ]);
  const row = await (
    "account" in lookup
      ? query.where("account_key.account_id", "=", lookup.account)
      : query.where("identifier.value_index", "=", await identifierValueIndex(server.keyring, lookup.identifier))
  )
    .orderBy("account_key.generation", "desc")
    .limit(1)
    .executeTakeFirst();
  if (!row) return null;
  return {
    accountId: row.account_id,
    identifier: await decryptIdentifierValue(server.keyring, row.value_ciphertext),
    generation: row.generation,
    encryptionPublicKey: row.encryption_public_key,
    signingPublicKey: row.signing_public_key,
    fingerprint: await fingerprint({
      encryptionPublicKey: decodeBase64Url(row.encryption_public_key),
      signingPublicKey: decodeBase64Url(row.signing_public_key),
    }),
  };
}

/**
 * The current public keys of an account, by its Identifier or by its id (`findAccountPublicKey`'s answer: its id,
 * Identifier, generation, keys and fingerprint, never its Name), for a signed-in account (`accountId`, the caller)
 * about to share with it, which shows the fingerprint to compare and shares to the account's id. Nobody, a malformed
 * id and an account without keys all give `null`. Each caller may look up only so many, by either way together (the
 * server's `publicKeyReadsPerAccount` limit), so nobody walks the Identifiers.
 *
 * @example
 * const read = await readAccountPublicKey(server, { accountId: caller.accountId, identifier: "ana" });
 * if (read.allowed && read.publicKey) // wrap the folder key to read.publicKey.encryptionPublicKey
 */
export async function readAccountPublicKey(
  server: AccountServer,
  { accountId, now = Date.now(), ...lookup }: { accountId: string; now?: number } & AccountPublicKeyLookup,
): Promise<AccountPublicKeyRead> {
  const limit = await limitRate(
    server.database,
    [{ key: `public-key-read:${accountId}`, rule: accountLimits(server).publicKeyReadsPerAccount }],
    {
      secret: deriveSecret(server.secret, "rate-limit"),
      now,
    },
  );
  if (!limit.allowed) return { allowed: false, retryAfterSeconds: limit.retryAfterSeconds };
  return { allowed: true, publicKey: await findAccountPublicKey(server, lookup as AccountPublicKeyLookup) };
}
