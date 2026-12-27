import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { checkAccountName } from "@sharadox/account-web-library/account-name";
import { encryptAccountName } from "@sharadox/account-web-library/account-name-field";
import type { AccountNameSet } from "@sharadox/account-web-library/account-name-set/type";

/**
 * Changes an account's Name (checked and tidied by `checkAccountName`), stored encrypted with the server's field keyring.
 *
 * @example
 * const result = await setAccountName(database, { keyring, accountId, name: "Ana Pires" });
 */
export async function setAccountName(
  database: Kysely<AccountDatabase>,
  { keyring, accountId, name }: { keyring: FieldKeyring; accountId: string; name: string },
): Promise<AccountNameSet> {
  const checked = checkAccountName(name);
  if (!checked.valid) return { changed: false, reason: "name" };
  await database
    .updateTable("account")
    .set({ name_ciphertext: await encryptAccountName(keyring, checked.name) })
    .where("id", "=", accountId)
    .execute();
  return { changed: true, name: checked.name };
}
