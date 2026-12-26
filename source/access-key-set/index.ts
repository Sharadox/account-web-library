import type { Kysely } from "kysely";
import { z } from "zod";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { PUBLIC_KEY_SHAPE } from "@sharadox/account-web-library/encrypted-value-shape";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

const KEYS_SHAPE = z.object({ encryptionPublicKey: PUBLIC_KEY_SHAPE, signingPublicKey: PUBLIC_KEY_SHAPE });

/**
 * An artificial-intelligence Access registers its own public keys (made where the agent runs, never by the server),
 * with its own token: folders are then shared to it. A new pair replaces the old. Other types of Access are refused
 * (`type`): a person's sign-in uses the account's keys.
 *
 * @example
 * await setAccessKey(database, { accessId: access.id, encryptionPublicKey, signingPublicKey });
 */
export async function setAccessKey(
  database: Kysely<AccountDatabase>,
  {
    accessId,
    encryptionPublicKey,
    signingPublicKey,
    now = Date.now(),
  }: { accessId: string; encryptionPublicKey: string; signingPublicKey: string; now?: number },
): Promise<{ set: true } | { set: false; reason: "invalid" | "type" }> {
  if (!KEYS_SHAPE.safeParse({ encryptionPublicKey, signingPublicKey }).success)
    return { set: false, reason: "invalid" };
  const agent = await database
    .selectFrom("access_artificial_intelligence")
    .select("id")
    .where("access_id", "=", accessId)
    .executeTakeFirst();
  if (!agent) return { set: false, reason: "type" };
  await database
    .insertInto("access_key")
    .values({
      access_id: accessId,
      encryption_public_key: encryptionPublicKey,
      signing_public_key: signingPublicKey,
      created_at: new Date(now),
    })
    .onConflict((conflict) =>
      conflict
        .column("access_id")
        .doUpdateSet({ encryption_public_key: encryptionPublicKey, signing_public_key: signingPublicKey }),
    )
    .execute();
  return { set: true };
}

/**
 * The public keys an Access of the account registered, to share a folder with it; undefined when it has none or
 * isn't the account's.
 *
 * @example
 * const keys = await readAccessKey(database, { accountId, accessId });
 */
export async function readAccessKey(
  database: Kysely<AccountDatabase>,
  { accountId, accessId }: { accountId: string; accessId: string },
): Promise<{ encryptionPublicKey: string; signingPublicKey: string } | undefined> {
  if (!isUuid(accessId)) return undefined;
  const row = await database
    .selectFrom("access_key")
    .innerJoin("access", "access.id", "access_key.access_id")
    .select(["access_key.encryption_public_key", "access_key.signing_public_key"])
    .where("access.id", "=", accessId)
    .where("access.account_id", "=", accountId)
    .executeTakeFirst();
  return row && { encryptionPublicKey: row.encryption_public_key, signingPublicKey: row.signing_public_key };
}
