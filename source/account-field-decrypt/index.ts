import { sql, type Kysely } from "kysely";
import { decryptColumn } from "@sharadox/field-encryption-web-library/column-decrypt";
import { runColumnTransaction } from "@sharadox/field-encryption-web-library/column-transaction";
import type {
  AccountFieldDecryptOptions,
  AccountFieldDecryptReport,
} from "@sharadox/account-web-library/account-field-decrypt/type";
import { ACCOUNT_SCHEMA } from "@sharadox/account-web-library/account-system-schema";

/**
 * The way back from `encryptAccountFields`, written and tested beside it and shipped only if field encryption ever
 * has to be undone (as the next forward migration, never by editing `0020-field-encryption`): in one transaction (the
 * caller's, or its own), opens every value of the four columns back into plain columns (`decryptColumn`), each
 * compared with its ciphertext, drops the ciphertexts and blind indexes, and puts back the checks and indexes the
 * plain columns had (the Name's, Identifier's, Email's and statement's rules, the Identifiers' unique `lower(value)`,
 * the Emails' unique address). Any failure rolls everything back. Reports counts only.
 *
 * @example
 * const report = await decryptAccountFields(transaction, { keyring });
 */
export function decryptAccountFields<Schema>(
  database: Kysely<Schema>,
  { keyring, dryRun = false }: AccountFieldDecryptOptions,
): Promise<AccountFieldDecryptReport> {
  return runColumnTransaction(database, dryRun, async (transaction) => {
    const column = (table: string, name: string) =>
      decryptColumn(transaction, { schema: ACCOUNT_SCHEMA, table, column: name, keyring }).then((report) => ({
        ...report,
        dryRun,
      }));
    const report = {
      "account.account.name": await column("account", "name"),
      "account.identifier.value": await column("identifier", "value"),
      "account.email.address": await column("email", "address"),
      "account.punishment_review.statement": await column("punishment_review", "statement"),
    };
    // The rules the plain columns had (0001 and 0002), word for word.
    await sql`alter table ${sql.id(ACCOUNT_SCHEMA, "account")} add constraint account_name_check
      check (length(name) between 1 and 50 and name = btrim(name) and name !~ '[[:cntrl:]]')`.execute(transaction);
    await sql`alter table ${sql.id(ACCOUNT_SCHEMA, "identifier")} add constraint identifier_value_check
      check (length(value) between 1 and 50 and value ~ '^[A-Za-z0-9]+([-_.][A-Za-z0-9]+)*$')`.execute(transaction);
    await sql`create unique index identifier_value_key on ${sql.id(ACCOUNT_SCHEMA, "identifier")} (lower(value))`.execute(
      transaction,
    );
    await sql`alter table ${sql.id(ACCOUNT_SCHEMA, "email")} add constraint email_address_check
      check (length(address) between 3 and 320 and address = lower(btrim(address))
        and address ~ '^[^@[:space:]]+@[^@[:space:]]+$')`.execute(transaction);
    await sql`alter table ${sql.id(ACCOUNT_SCHEMA, "email")} add constraint email_address_key unique (address)`.execute(
      transaction,
    );
    await sql`alter table ${sql.id(ACCOUNT_SCHEMA, "punishment_review")} add constraint punishment_review_statement_check
      check (length(statement) between 1 and 2000)`.execute(transaction);
    return report;
  });
}
