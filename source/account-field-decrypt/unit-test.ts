import { sql, type Kysely } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import { createTestFieldKeyring } from "@sharadox/field-encryption-web-library/test-keyring";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { encryptAccountFields } from "@sharadox/account-web-library/account-field-encrypt";
import { decryptAccountFields } from "@sharadox/account-web-library/account-field-decrypt";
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

/** Every row of the four tables, by id, as plain values (and their audit times), read for comparing. */
const snapshot = async () => ({
  account: await plain.database.selectFrom("account").select(["id", "name", "created_at"]).orderBy("id").execute(),
  identifier: await plain.database.selectFrom("identifier").select(["id", "value"]).orderBy("id").execute(),
  email: await plain.database.selectFrom("email").select(["id", "contact_id", "address"]).orderBy("id").execute(),
  punishment_review: await plain.database
    .selectFrom("punishment_review")
    .select(["id", "statement"])
    .orderBy("id")
    .execute(),
});

/** The checks and indexes of the four tables, by name and definition. */
const rules = async () => ({
  checks: (
    await sql<{ name: string; definition: string }>`select conname as name, pg_get_constraintdef(oid) as definition
      from pg_constraint where connamespace = 'account'::regnamespace and contype in ('c', 'u')
      and conrelid::regclass::text in ('account', 'identifier', 'email', 'punishment_review')
      order by conname`.execute(plain.database)
  ).rows,
  indexes: (
    await sql<{ name: string; definition: string }>`select indexname as name, indexdef as definition from pg_indexes
      where schemaname = 'account' and tablename in ('account', 'identifier', 'email', 'punishment_review')
      order by indexname`.execute(plain.database)
  ).rows,
});

test("encrypting then decrypting gives back every value, check and index as they were (the way back, tested)", async () => {
  const ana = await createPlainTestAccount(plain.database, "Ana");
  await createPlainTestAccount(plain.database, "Bea.Pires");
  const typed = plain.database as unknown as Kysely<AccountDatabase>;
  const applicationId = await createTestApplication(typed, ana.accountId);
  const rule = await createTestRule(typed, { applicationId, identifier: "spam" });
  const issued = await issueTestPunishment(typed, { rule, identifierIds: [ana.identifierId] });
  await plain.database
    .insertInto("punishment_review")
    .values({ issued_punishment_id: issued, statement: "Olá 😀" })
    .execute();
  const before = await snapshot();
  const rulesBefore = await rules();

  await plain.database
    .transaction()
    .execute((transaction) => encryptAccountFields<PlainAccountServerDatabase>(transaction, { keyring }));
  const report = await plain.database
    .transaction()
    .execute((transaction) => decryptAccountFields<PlainAccountServerDatabase>(transaction, { keyring }));
  expect(report).toEqual({
    "account.account.name": expect.objectContaining({ rows: 2, decrypted: 2, verified: 2 }),
    "account.identifier.value": expect.objectContaining({ rows: 2, decrypted: 2, verified: 2 }),
    "account.email.address": expect.objectContaining({ rows: 2, decrypted: 2, verified: 2 }),
    "account.punishment_review.statement": expect.objectContaining({ rows: 1, decrypted: 1, verified: 1 }),
  });
  expect(await snapshot()).toEqual(before);
  expect(await rules()).toEqual(rulesBefore);

  // The rules are back: case-insensitive uniqueness and the shapes.
  await expect(plain.database.insertInto("identifier").values({ value: "ANA" }).execute()).rejects.toMatchObject({
    constraint: "identifier_value_key",
  });
  await expect(plain.database.insertInto("identifier").values({ value: "a--b" }).execute()).rejects.toMatchObject({
    constraint: "identifier_value_check",
  });
});

test("a dry run reports and changes nothing", async () => {
  await createPlainTestAccount(plain.database, "Ana");
  await encryptAccountFields(plain.database, { keyring });
  const report = await decryptAccountFields(plain.database, { keyring, dryRun: true });
  expect(report["account.account.name"]).toEqual(expect.objectContaining({ rows: 1, verified: 1, dryRun: true }));
  const { rows } = await sql<{ column_name: string }>`select column_name from information_schema.columns
    where table_schema = 'account' and table_name = 'account'`.execute(plain.database);
  expect(rows.map(({ column_name }) => column_name)).toContain("name_ciphertext");
});
