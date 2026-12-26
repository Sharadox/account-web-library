import { createHash, randomBytes } from "node:crypto";
import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";

/** How long a WebAuthn challenge may be answered: 5 minutes, in milliseconds. */
export const PASSKEY_CHALLENGE_LIFETIME = 300_000;

const hash = (challenge: string) => createHash("sha256").update(challenge).digest("hex");

/**
 * Makes a WebAuthn challenge (32 random bytes, base64url) and keeps only its hash, for 5 minutes; a registration's
 * names the account it is for. The expired ones go at the same time.
 *
 * @example
 * const { challenge } = await createPasskeyChallenge(database, { accountId, now });
 */
export async function createPasskeyChallenge(
  database: Kysely<AccountDatabase>,
  { accountId, now = Date.now() }: { accountId?: string; now?: number },
): Promise<{ challenge: string }> {
  const challenge = randomBytes(32).toString("base64url");
  await database.deleteFrom("passkey_challenge").where("expires_at", "<=", new Date(now)).execute();
  const { id } = await database
    .insertInto("passkey_challenge")
    .values({ challenge_hash: hash(challenge), expires_at: new Date(now + PASSKEY_CHALLENGE_LIFETIME) })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (accountId)
    await database
      .insertInto("passkey_challenge_account")
      .values({ passkey_challenge_id: id, account_id: accountId })
      .execute();
  return { challenge };
}

/**
 * Spends a challenge: true once, if it was made, hasn't expired and is of the same kind (a registration's for that
 * `accountId`, an authentication's without one). Whatever the answer, the challenge is gone, so it never works twice.
 *
 * @example
 * if (!(await spendPasskeyChallenge(database, { challenge, accountId, now }))) return { added: false, reason: "challenge" };
 */
export async function spendPasskeyChallenge(
  database: Kysely<AccountDatabase>,
  { challenge, accountId, now = Date.now() }: { challenge: string; accountId?: string; now?: number },
): Promise<boolean> {
  const spent = await database
    .with("spent", (query) =>
      query
        .deleteFrom("passkey_challenge")
        .where("challenge_hash", "=", hash(challenge))
        .returning(["id", "expires_at"]),
    )
    .selectFrom("spent")
    .leftJoin("passkey_challenge_account", "passkey_challenge_account.passkey_challenge_id", "spent.id")
    .select(["spent.expires_at", "passkey_challenge_account.account_id"])
    .executeTakeFirst();
  if (!spent || spent.expires_at.getTime() <= now) return false;
  return (spent.account_id ?? undefined) === accountId;
}
