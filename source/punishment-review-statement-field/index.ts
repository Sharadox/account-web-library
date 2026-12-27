import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/** The column a Punishment Review's statement is encrypted in (`punishment_review.statement_ciphertext`). */
export const PUNISHMENT_REVIEW_STATEMENT_COLUMN = "account.punishment_review.statement";

/**
 * A Punishment Review's statement as stored: the rule the database checked before it was encrypted (1 to 2,000
 * characters), then encrypted. Throws for one breaking the rule; the message never holds it.
 *
 * @example
 * const statement_ciphertext = await encryptPunishmentReviewStatement(keyring, "I was not there.");
 */
export function encryptPunishmentReviewStatement(keyring: FieldKeyring, statement: string): Promise<string> {
  const length = [...statement].length;
  if (length < 1 || length > 2000)
    return Promise.reject(new Error(`${PUNISHMENT_REVIEW_STATEMENT_COLUMN}: 1 to 2,000 characters`));
  return encryptField(keyring, { column: PUNISHMENT_REVIEW_STATEMENT_COLUMN, value: statement });
}

/**
 * Opens a stored Punishment Review's statement (`punishment_review.statement_ciphertext`).
 *
 * @example
 * const statement = await decryptPunishmentReviewStatement(keyring, row.statement_ciphertext);
 */
export function decryptPunishmentReviewStatement(keyring: FieldKeyring, ciphertext: string): Promise<string> {
  return decryptField(keyring, { column: PUNISHMENT_REVIEW_STATEMENT_COLUMN, ciphertext });
}
