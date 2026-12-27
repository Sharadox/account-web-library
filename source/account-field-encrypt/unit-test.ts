import { sql, type Kysely } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { encryptAccountFields } from "@sharadox/account-web-library/account-field-encrypt";
import { decryptAccountName } from "@sharadox/account-web-library/account-name-field";
import { decryptIdentifierValue, identifierValueIndex } from "@sharadox/account-web-library/identifier-value-field";
import { decryptEmailAddress, emailAddressIndex } from "@sharadox/account-web-library/email-address-field";
import { decryptPunishmentReviewStatement } from "@sharadox/account-web-library/punishment-review-statement-field";
import {
  createPlainTestAccount,
  createPlainTestAccountDatabase,
} from "@sharadox/account-web-library/test-plain-database";
import type { PlainAccountServerDatabase } from "@sharadox/account-web-library/test-plain-database/type";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";

const keyring = createTestFieldKeyring();
let plain: MemoryDatabase<PlainAccountServerDatabase>;
beforeEach(async () => (plain = await createPlainTestAccountDatabase()));
afterEach(() => plain.close());

/** The columns of a table, in order. */
const columns = async (table: string) =>
  (
    await sql<{ column_name: string }>`select column_name from information_schema.columns
      where table_schema = 'account' and table_name = ${table} order by ordinal_position`.execute(plain.database)
  ).rows.map(({ column_name }) => column_name);

/** Two accounts, and a Punishment Review by the first. */
const seed = async () => {
  const ana = await createPlainTestAccount(plain.database, "Ana");
  const bea = await createPlainTestAccount(plain.database, "Bea.Pires");
  const typed = plain.database as unknown as Kysely<AccountDatabase>;
  const applicationId = await createTestApplication(typed, ana.accountId);
  const rule = await createTestRule(typed, { applicationId, identifier: "spam" });
  const issued = await issueTestPunishment(typed, { rule, identifierIds: [bea.identifierId] });
  await plain.database
    .insertInto("punishment_review")
    .values({ issued_punishment_id: issued, statement: "I was not there.\nPlease look again." })
    .execute();
  return { ana, bea };
};

test("encrypts the four personal columns in the caller's transaction, every value checked, and drops the plain ones", async () => {
  await seed();
  const report = await plain.database
    .transaction()
    .execute((transaction) => encryptAccountFields<PlainAccountServerDatabase>(transaction, { keyring }));
  expect(report).toEqual({
    "account.account.name": expect.objectContaining({ rows: 2, encrypted: 2, verified: 2, dryRun: false }),
    "account.identifier.value": expect.objectContaining({
      rows: 2,
      verified: 2,
      indexCollisions: 0,
      droppedIndexes: 1,
    }),
    "account.email.address": expect.objectContaining({ rows: 2, verified: 2, indexCollisions: 0 }),
    "account.punishment_review.statement": expect.objectContaining({ rows: 1, verified: 1 }),
  });
  expect(await columns("account")).toContain("name_ciphertext");
  expect(await columns("account")).not.toContain("name");
  expect(await columns("identifier")).toEqual(expect.arrayContaining(["value_ciphertext", "value_index"]));
  expect(await columns("identifier")).not.toContain("value");
  expect(await columns("email")).toEqual(expect.arrayContaining(["address_ciphertext", "address_index"]));
  expect(await columns("email")).not.toContain("address");
  expect(await columns("punishment_review")).toContain("statement_ciphertext");
  expect(await columns("punishment_review")).not.toContain("statement");

  const database = plain.database as unknown as Kysely<AccountDatabase>;
  const names = await database.selectFrom("account").select("name_ciphertext").orderBy("created_at").execute();
  expect(await Promise.all(names.map(({ name_ciphertext }) => decryptAccountName(keyring, name_ciphertext)))).toEqual([
    "Ana",
    "Bea.Pires",
  ]);
  const identifiers = await database.selectFrom("identifier").selectAll().orderBy("created_at").execute();
  expect(await Promise.all(identifiers.map((row) => decryptIdentifierValue(keyring, row.value_ciphertext)))).toEqual([
    "Ana",
    "Bea.Pires",
  ]);
  expect(identifiers[1]!.value_index).toBe(await identifierValueIndex(keyring, "bea.pires"));
  const emails = await database.selectFrom("email").selectAll().orderBy("created_at").execute();
  expect(await Promise.all(emails.map((row) => decryptEmailAddress(keyring, row.address_ciphertext)))).toEqual([
    "ana@example.com",
    "bea.pires@example.com",
  ]);
  expect(emails[0]!.address_index).toBe(await emailAddressIndex(keyring, "ana@example.com"));
  const review = await database
    .selectFrom("punishment_review")
    .select("statement_ciphertext")
    .executeTakeFirstOrThrow();
  expect(await decryptPunishmentReviewStatement(keyring, review.statement_ciphertext)).toBe(
    "I was not there.\nPlease look again.",
  );

  // The blind indexes keep Identifiers and Emails unique, without regard to case.
  const copy = { value_ciphertext: identifiers[0]!.value_ciphertext, value_index: identifiers[0]!.value_index };
  await expect(database.insertInto("identifier").values(copy).execute()).rejects.toMatchObject({
    constraint: "identifier_value_index_unique",
  });
  await expect(
    database.transaction().execute(async (transaction) => {
      const contact = await transaction.insertInto("contact").defaultValues().returning("id").executeTakeFirstOrThrow();
      await transaction
        .insertInto("email")
        .values({ contact_id: contact.id, address_ciphertext: "x", address_index: emails[0]!.address_index })
        .execute();
    }),
  ).rejects.toMatchObject({ constraint: "email_address_index_unique" });
});

test("a dry run reports the same counts and changes nothing", async () => {
  await seed();
  const report = await encryptAccountFields(plain.database, { keyring, dryRun: true });
  expect(report["account.email.address"]).toEqual(expect.objectContaining({ rows: 2, verified: 2, dryRun: true }));
  expect(await columns("email")).toContain("address");
  expect(await columns("email")).not.toContain("address_ciphertext");
  expect(await columns("account")).toContain("name");
});

test("a failure on any column rolls back every column before it", async () => {
  await seed();
  // A keyring that can't encrypt the last column.
  const failing = {
    ...keyring,
    currentKeyIdentifier: keyring.currentKeyIdentifier,
    keyIdentifiers: keyring.keyIdentifiers,
    hasKey: (identifier: string) => keyring.hasKey(identifier),
    indexKey: (column: string) => keyring.indexKey(column as never),
    encryptionKey: (column: string, identifier?: string) =>
      column === "account.punishment_review.statement"
        ? Promise.reject(new Error("no key for this column"))
        : keyring.encryptionKey(column as never, identifier),
    toJSON: () => keyring.toJSON(),
  };
  await expect(encryptAccountFields(plain.database, { keyring: failing })).rejects.toThrow("no key for this column");
  expect(await columns("account")).toContain("name");
  expect(await columns("account")).not.toContain("name_ciphertext");
  expect(await columns("email")).toContain("address");
});
