import { blindIndex } from "@sharadox/field-encryption-web-library/blind-index";
import { decryptField } from "@sharadox/field-encryption-web-library/field-decrypt";
import { encryptField } from "@sharadox/field-encryption-web-library/field-encrypt";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

/** The column an Email is encrypted in (`email.address_ciphertext`, with its blind index `address_index`). */
export const EMAIL_ADDRESS_COLUMN = "account.email.address";

/** The shape the database checked: one `@`, something either side, no spaces. */
const SHAPE = /^[^@\s]+@[^@\s]+$/u;

/**
 * The blind index an Email is found and kept unique by (`email.address_index`), trimmed and lowercase first.
 *
 * @example
 * database.selectFrom("email").where("address_index", "=", await emailAddressIndex(keyring, "ana@example.com"));
 */
export function emailAddressIndex(keyring: FieldKeyring, address: string): Promise<string> {
  return blindIndex(keyring, { column: EMAIL_ADDRESS_COLUMN, value: address, normalize: "lowercase" });
}

/**
 * An Email as stored: the rule the database checked before it was encrypted (3 to 320 characters, already lowercase
 * and trimmed, one `@` and no spaces: `normalizeEmail`'s form), then the columns to write: its ciphertext and its
 * blind index. Throws for one breaking the rule; the message never holds it.
 *
 * @example
 * await database.insertInto("email").values({ contact_id, ...(await encryptEmailAddress(keyring, "ana@example.com")) });
 */
export async function encryptEmailAddress(
  keyring: FieldKeyring,
  address: string,
): Promise<{ address_ciphertext: string; address_index: string }> {
  const length = [...address].length;
  if (length < 3 || length > 320 || address !== address.trim().toLowerCase() || !SHAPE.test(address))
    throw new Error(`${EMAIL_ADDRESS_COLUMN}: 3 to 320 characters, lowercase and trimmed, with one @ and no spaces`);
  return {
    address_ciphertext: await encryptField(keyring, { column: EMAIL_ADDRESS_COLUMN, value: address }),
    address_index: await emailAddressIndex(keyring, address),
  };
}

/**
 * Opens a stored Email (`email.address_ciphertext`), to show it or send to it.
 *
 * @example
 * const address = await decryptEmailAddress(keyring, row.address_ciphertext); // "ana@example.com"
 */
export function decryptEmailAddress(keyring: FieldKeyring, ciphertext: string): Promise<string> {
  return decryptField(keyring, { column: EMAIL_ADDRESS_COLUMN, ciphertext });
}
