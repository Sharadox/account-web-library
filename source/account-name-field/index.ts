import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/** The column an account's Name is encrypted in (`account.name_ciphertext`). */
export const ACCOUNT_NAME_COLUMN = "account.account.name";

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;

/**
 * An account's Name as stored: the rule the database checked before it was encrypted (1 to 50 characters, no spaces
 * around it, no control characters), then encrypted under the keyring's current key. Throws for a Name breaking the
 * rule (callers tidy and check it first with `checkAccountName`); the message never holds the Name.
 *
 * @example
 * await database.updateTable("account").set({ name_ciphertext: await encryptAccountName(keyring, "Ana Pires") });
 */
export function encryptAccountName(keyring: FieldKeyring, name: string): Promise<string> {
  const length = [...name].length;
  if (length < 1 || length > 50 || name !== name.replace(/^ +| +$/g, "") || CONTROL.test(name))
    return Promise.reject(new Error(`${ACCOUNT_NAME_COLUMN}: 1 to 50 characters, trimmed, without control characters`));
  return encryptField(keyring, { column: ACCOUNT_NAME_COLUMN, value: name });
}

/**
 * Opens an account's stored Name (`account.name_ciphertext`).
 *
 * @example
 * const name = await decryptAccountName(keyring, row.name_ciphertext); // "Ana Pires"
 */
export function decryptAccountName(keyring: FieldKeyring, ciphertext: string): Promise<string> {
  return decryptField(keyring, { column: ACCOUNT_NAME_COLUMN, ciphertext });
}
