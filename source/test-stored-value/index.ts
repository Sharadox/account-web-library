import type { Kysely } from "kysely";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { decryptAccountName } from "@sharadox/account-web-library/account-name-field";
import { decryptEmailAddress } from "@sharadox/account-web-library/email-address-field";
import { decryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { decryptPunishmentReviewStatement } from "@sharadox/account-web-library/punishment-review-statement-field";
import { TEST_FIELD_KEYRING } from "@sharadox/account-web-library/test-database";

/** Opened values, in alphabetical order. */
const sorted = async (values: Promise<string>[]) => (await Promise.all(values)).sort();

/**
 * For tests: every account's Name as stored, opened (with `TEST_FIELD_KEYRING` by default), in alphabetical order.
 *
 * @example
 * expect(await readTestNames(memory.database)).toEqual(["Ana", "owner"]);
 */
export async function readTestNames(
  database: Kysely<AccountDatabase>,
  keyring: FieldKeyring = TEST_FIELD_KEYRING,
): Promise<string[]> {
  const rows = await database.selectFrom("account").select("name_ciphertext").execute();
  return sorted(rows.map(({ name_ciphertext }) => decryptAccountName(keyring, name_ciphertext)));
}

/**
 * For tests: every Identifier as stored, opened, in alphabetical order.
 *
 * @example
 * expect(await readTestIdentifiers(memory.database)).toEqual(["ana", "owner"]);
 */
export async function readTestIdentifiers(
  database: Kysely<AccountDatabase>,
  keyring: FieldKeyring = TEST_FIELD_KEYRING,
): Promise<string[]> {
  const rows = await database.selectFrom("identifier").select("value_ciphertext").execute();
  return sorted(rows.map(({ value_ciphertext }) => decryptIdentifierValue(keyring, value_ciphertext)));
}

/**
 * For tests: every Email as stored, opened, in alphabetical order.
 *
 * @example
 * expect(await readTestEmails(memory.database)).toEqual(["ana@example.com"]);
 */
export async function readTestEmails(
  database: Kysely<AccountDatabase>,
  keyring: FieldKeyring = TEST_FIELD_KEYRING,
): Promise<string[]> {
  const rows = await database.selectFrom("email").select("address_ciphertext").execute();
  return sorted(rows.map(({ address_ciphertext }) => decryptEmailAddress(keyring, address_ciphertext)));
}

/**
 * For tests: every Punishment Review's statement as stored, opened, in alphabetical order.
 *
 * @example
 * expect(await readTestStatements(memory.database)).toEqual(["It was someone else."]);
 */
export async function readTestStatements(
  database: Kysely<AccountDatabase>,
  keyring: FieldKeyring = TEST_FIELD_KEYRING,
): Promise<string[]> {
  const rows = await database.selectFrom("punishment_review").select("statement_ciphertext").execute();
  return sorted(
    rows.map(({ statement_ciphertext }) => decryptPunishmentReviewStatement(keyring, statement_ciphertext)),
  );
}
