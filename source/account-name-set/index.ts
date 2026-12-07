import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { checkAccountName } from "@sharadox/account-web-library/account-name";
import type { AccountNameSet } from "@sharadox/account-web-library/account-name-set/type";

/**
 * Changes an account's Name (checked and tidied by `checkAccountName`).
 *
 * @example
 * const result = await setAccountName(database, { accountId, name: "Ana Pires" });
 */
export async function setAccountName(
  database: Kysely<AccountDatabase>,
  { accountId, name }: { accountId: string; name: string },
): Promise<AccountNameSet> {
  const checked = checkAccountName(name);
  if (!checked.valid) return { changed: false, reason: "name" };
  await database.updateTable("account").set({ name: checked.name }).where("id", "=", accountId).execute();
  return { changed: true, name: checked.name };
}
