import type { Kysely } from "kysely";
import { encryptColumn } from "@sharadox/field-encryption-web-library/column-encrypt";
import { runColumnTransaction } from "@sharadox/field-encryption-web-library/column-transaction";
import type {
  AccountFieldEncryptOptions,
  AccountFieldEncryptReport,
} from "@sharadox/account-web-library/account-field-encrypt/type";
import { ACCOUNT_SCHEMA } from "@sharadox/account-web-library/account-system-schema";

/**
 * Encrypts the account system's four personal columns in place (`field-encryption-web-library`'s `encryptColumn`),
 * in one transaction (the caller's, or its own): `account.name`, `identifier.value` and `email.address` (each with a
 * unique, lowercase blind index: sign-in and uniqueness look them up by it) and `punishment_review.statement`. Every
 * value is opened again and compared before the plain column goes, with its checks and indexes (the code that writes
 * the columns checks their rules now: `encryptAccountName`, `encryptIdentifierValue`, `encryptEmailAddress`,
 * `encryptPunishmentReviewStatement`). Any failure rolls every column back. Migration `0020-field-encryption` runs it;
 * `decryptAccountFields` is the way back. Reports counts only.
 *
 * @example
 * const report = await encryptAccountFields(database, { keyring, dryRun: true }); // counts, nothing changed
 */
export function encryptAccountFields<Schema>(
  database: Kysely<Schema>,
  { keyring, dryRun = false }: AccountFieldEncryptOptions,
): Promise<AccountFieldEncryptReport> {
  return runColumnTransaction(database, dryRun, async (transaction) => {
    const column = (table: string, name: string, indexed: boolean) =>
      encryptColumn(transaction, {
        schema: ACCOUNT_SCHEMA,
        table,
        column: name,
        keyring,
        ...(indexed ? { index: { unique: true, normalize: "lowercase" as const } } : {}),
      }).then((report) => ({ ...report, dryRun }));
    return {
      "account.account.name": await column("account", "name", false),
      "account.identifier.value": await column("identifier", "value", true),
      "account.email.address": await column("email", "address", true),
      "account.punishment_review.statement": await column("punishment_review", "statement", false),
    };
  });
}
