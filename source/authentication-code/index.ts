import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type {
  AuthenticationCodeVerification,
  CreatedAuthenticationCode,
} from "@sharadox/account-web-library/authentication-code/type";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { createOneTimeCode, hashOneTimeCode, matchesOneTimeCode } from "@sharadox/account-web-library/one-time-code";
import { deriveSecret } from "@sharadox/account-web-library/secret-derivation";

/** How long an Authentication Code works, in seconds. */
export const AUTHENTICATION_CODE_LIFETIME_SECONDS = 600;

/** How long before another code may be sent to the same Contact, in seconds. */
export const AUTHENTICATION_CODE_RESEND_SECONDS = 60;

/** How many tries a code allows. */
export const AUTHENTICATION_CODE_ATTEMPTS = 5;

const hashing = (secret: string, contactId: string) => ({
  pepper: deriveSecret(secret, "authentication-code"),
  purpose: `authentication-code:${contactId}`,
});

/**
 * A new Authentication Code for a Contact, replacing any before it: 6 digits, 10 minutes, stored only as an HMAC
 * bound to the Contact. Send it, never store it. Rate limits come first (`sendAuthenticationCode`).
 *
 * @example
 * const { code, expiresAt } = await createAuthenticationCode(database, { contactId, secret: server.secret });
 */
export function createAuthenticationCode(
  database: Kysely<AccountDatabase>,
  { contactId, secret, now = Date.now() }: { contactId: string; secret: string; now?: number },
): Promise<CreatedAuthenticationCode> {
  const code = createOneTimeCode();
  const expiresAt = new Date(now + AUTHENTICATION_CODE_LIFETIME_SECONDS * 1000);
  return inTransaction(database, async (transaction) => {
    await transaction.deleteFrom("authentication_code").where("contact_id", "=", contactId).execute();
    await transaction
      .insertInto("authentication_code")
      .values({
        contact_id: contactId,
        code_hash: hashOneTimeCode(code, hashing(secret, contactId)),
        created_at: new Date(now),
        expires_at: expiresAt,
      })
      .execute();
    return { code, expiresAt };
  });
}

/**
 * Checks a typed Authentication Code (spaces ignored). A right code is deleted (it works once); a wrong one counts,
 * and the fifth wrong one deletes the code; an expired code is deleted. Codes are deleted once useless.
 *
 * @example
 * const result = await verifyAuthenticationCode(database, { contactId, code: typed, secret: server.secret });
 */
export function verifyAuthenticationCode(
  database: Kysely<AccountDatabase>,
  { contactId, code, secret, now = Date.now() }: { contactId: string; code: string; secret: string; now?: number },
): Promise<AuthenticationCodeVerification> {
  return inTransaction(database, async (transaction): Promise<AuthenticationCodeVerification> => {
    const row = await transaction
      .selectFrom("authentication_code")
      .select(["id", "code_hash", "attempt_count", "expires_at"])
      .where("contact_id", "=", contactId)
      .forUpdate()
      .executeTakeFirst();
    if (!row) return { valid: false, reason: "none" };
    if (row.expires_at.getTime() <= now) {
      await transaction.deleteFrom("authentication_code").where("id", "=", row.id).execute();
      return { valid: false, reason: "none" };
    }
    if (matchesOneTimeCode(code, row.code_hash, hashing(secret, contactId))) {
      await transaction.deleteFrom("authentication_code").where("id", "=", row.id).execute();
      return { valid: true };
    }
    if (row.attempt_count + 1 >= AUTHENTICATION_CODE_ATTEMPTS)
      await transaction.deleteFrom("authentication_code").where("id", "=", row.id).execute();
    else
      await transaction
        .updateTable("authentication_code")
        .set({ attempt_count: row.attempt_count + 1 })
        .where("id", "=", row.id)
        .execute();
    return { valid: false, reason: "incorrect" };
  });
}
