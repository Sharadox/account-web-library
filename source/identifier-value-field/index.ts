import { blindIndex } from "@sharadox/field-encryption-web-library/blind-index";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { checkIdentifier } from "@sharadox/account-web-library/identifier";

/** The column an Identifier is encrypted in (`identifier.value_ciphertext`, with its blind index `value_index`). */
export const IDENTIFIER_VALUE_COLUMN = "account.identifier.value";

/**
 * The blind index an Identifier is found and kept unique by, without regard to case (`identifier.value_index`).
 *
 * @example
 * database.selectFrom("identifier").where("value_index", "=", await identifierValueIndex(keyring, "Ana"));
 */
export function identifierValueIndex(keyring: FieldKeyring, value: string): Promise<string> {
  return blindIndex(keyring, { column: IDENTIFIER_VALUE_COLUMN, value, normalize: "lowercase" });
}

/**
 * An Identifier as stored: the rule the database checked before it was encrypted (`checkIdentifier`: 1 to 50 letters
 * or digits, single `-`, `_` or `.` between them), then the columns to write: its ciphertext, as written, and its
 * blind index. Throws for one breaking the rule; the message never holds it.
 *
 * @example
 * await database.insertInto("identifier").values(await encryptIdentifierValue(keyring, "Ana")).execute();
 */
export async function encryptIdentifierValue(
  keyring: FieldKeyring,
  value: string,
): Promise<{ value_ciphertext: string; value_index: string }> {
  if (!checkIdentifier(value).valid)
    throw new Error(`${IDENTIFIER_VALUE_COLUMN}: 1 to 50 letters or digits, with single - _ or . between them`);
  return {
    value_ciphertext: await encryptField(keyring, { column: IDENTIFIER_VALUE_COLUMN, value }),
    value_index: await identifierValueIndex(keyring, value),
  };
}

/**
 * Opens a stored Identifier (`identifier.value_ciphertext`), as it was written.
 *
 * @example
 * const identifier = await decryptIdentifierValue(keyring, row.value_ciphertext); // "Ana"
 */
export function decryptIdentifierValue(keyring: FieldKeyring, ciphertext: string): Promise<string> {
  return decryptField(keyring, { column: IDENTIFIER_VALUE_COLUMN, ciphertext });
}
