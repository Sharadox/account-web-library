import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import { decryptAccountName } from "@sharadox/account-web-library/account-name-field";
import { decryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountSummary } from "@sharadox/account-web-library/account-read/type";

/**
 * An account's Name, Identifier and creation date, opened with the server's field keyring; undefined when it doesn't
 * exist.
 *
 * @example
 * const account = await readAccount(database, { keyring, accountId: access.accountId });
 */
export async function readAccount(
  database: Kysely<AccountDatabase>,
  { keyring, accountId }: { keyring: FieldKeyring; accountId: string },
): Promise<AccountSummary | undefined> {
  const row = await database
    .selectFrom("account")
    .innerJoin("account_identifier", "account_identifier.account_id", "account.id")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select(["account.id", "account.name_ciphertext", "account.created_at", "identifier.value_ciphertext"])
    .where("account.id", "=", accountId)
    .executeTakeFirst();
  return (
    row && {
      id: row.id,
      name: await decryptAccountName(keyring, row.name_ciphertext),
      identifier: await decryptIdentifierValue(keyring, row.value_ciphertext),
      createdAt: row.created_at,
    }
  );
}
