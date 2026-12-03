import { createPrivateKey, generateKeyPairSync } from "node:crypto";
import { sql, type Kysely } from "kysely";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { decryptSecret, encryptSecret } from "@sharadox/account-web-library/secret-encryption";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";
import type { PublicSigningKeys, SigningKey } from "@sharadox/account-web-library/signing-key/type";

const DAY = 86_400_000;
/** How long a key signs before the next one replaces it. */
const SIGNING_DAYS = 90;
/** How long a replaced key stays published, longer than any token it signed lasts. */
const PUBLISHED_DAYS = 1;

const encryptionKey = (secret: string) => deriveSecret(secret, "signing-key-encryption");
const readCurrent = (database: Kysely<AccountDatabase>, now: number) =>
  database
    .selectFrom("signing_key")
    .selectAll()
    .where("retired_at", "is", null)
    .where("created_at", ">", new Date(now - SIGNING_DAYS * DAY))
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(1)
    .executeTakeFirst();

/** One at a time, so two servers starting together make one key. */
const lockKeys = (transaction: Kysely<AccountDatabase>) =>
  sql`lock table signing_key in share row exclusive mode`.execute(transaction);

async function replaceKey(
  transaction: Kysely<AccountDatabase>,
  { secret, now }: { secret: string; now: number },
): Promise<SigningKey> {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const keyId = uuidVersion7({ now });
  await transaction
    .updateTable("signing_key")
    .set({ retired_at: new Date(now) })
    .where("retired_at", "is", null)
    .execute();
  await transaction
    .insertInto("signing_key")
    .values({
      id: keyId,
      public_key: JSON.stringify(publicKey.export({ format: "jwk" })),
      private_key_ciphertext: encryptSecret(privateKey.export({ format: "der", type: "pkcs8" }), encryptionKey(secret)),
      created_at: new Date(now),
    })
    .execute();
  return { keyId, privateKey };
}

/**
 * The key ID and logout tokens are signed with now: made the first time, and replaced after 90 days. Its private half
 * is stored encrypted under a key derived from the server's secret, so a leaked database signs nothing.
 *
 * @example
 * const key = await currentSigningKey(server.database, { secret: server.secret });
 * createSignedToken(claims, { ...key, type: "JWT" });
 */
export async function currentSigningKey(
  database: Kysely<AccountDatabase>,
  { secret, now = Date.now() }: { secret: string; now?: number },
): Promise<SigningKey> {
  const open = (row: { id: string; private_key_ciphertext: string }): SigningKey => ({
    keyId: row.id,
    privateKey: createPrivateKey({
      key: Buffer.from(decryptSecret(row.private_key_ciphertext, encryptionKey(secret))),
      format: "der",
      type: "pkcs8",
    }),
  });
  const current = await readCurrent(database, now);
  if (current) return open(current);
  return database.transaction().execute(async (transaction) => {
    await lockKeys(transaction);
    const made = await readCurrent(transaction, now);
    return made ? open(made) : replaceKey(transaction, { secret, now });
  });
}

/**
 * Replaces the signing key at once (a leaked secret, or by hand); the old one stays published for a day, so the
 * tokens it signed can still be checked.
 *
 * @example
 * await rotateSigningKey(server.database, { secret: server.secret });
 */
export async function rotateSigningKey(
  database: Kysely<AccountDatabase>,
  { secret, now = Date.now() }: { secret: string; now?: number },
): Promise<SigningKey> {
  return database.transaction().execute(async (transaction) => {
    await lockKeys(transaction);
    return replaceKey(transaction, { secret, now });
  });
}

/**
 * The public keys that check our tokens, as the JSON Web Key Set the JWKS address answers with.
 *
 * @example
 * return Response.json(await publicSigningKeys(server.database));
 */
export async function publicSigningKeys(
  database: Kysely<AccountDatabase>,
  { now = Date.now() }: { now?: number } = {},
): Promise<PublicSigningKeys> {
  const rows = await database
    .selectFrom("signing_key")
    .select(["id", "public_key"])
    .where((where) =>
      where.or([where("retired_at", "is", null), where("retired_at", ">", new Date(now - PUBLISHED_DAYS * DAY))]),
    )
    .orderBy("created_at", "desc")
    .execute();
  return { keys: rows.map((row) => ({ ...row.public_key, kid: row.id, use: "sig", alg: "ES256" })) };
}

/**
 * Forgets the keys no longer published, from the daily job. Returns how many went.
 *
 * @example
 * await pruneSigningKeys(server.database);
 */
export async function pruneSigningKeys(
  database: Kysely<AccountDatabase>,
  { now = Date.now() }: { now?: number } = {},
): Promise<number> {
  const result = await database
    .deleteFrom("signing_key")
    .where("retired_at", "<=", new Date(now - PUBLISHED_DAYS * DAY))
    .executeTakeFirst();
  return Number(result.numDeletedRows);
}
