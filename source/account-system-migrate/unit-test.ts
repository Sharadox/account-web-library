import { afterEach, beforeEach, expect, test } from "vitest";
import { sql } from "kysely";
import { migrate } from "@sharadox/database-web-library/migration";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import { protectionMigrations } from "@sharadox/protection-web-library/protection-migrate";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { ACCOUNT_MIGRATION_TABLE, accountMigrations } from "@sharadox/account-web-library/account-migration";
import { migrateAccountSystem } from "@sharadox/account-web-library/account-system-migrate";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import {
  createPlainTestAccount,
  createPlainTestAccountDatabase,
} from "@sharadox/account-web-library/test-plain-database";
import { readAccount } from "@sharadox/account-web-library/account-read";
import { findEmailContact } from "@sharadox/account-web-library/email-contact";
import type { Kysely } from "kysely";
import type { FieldKeyring } from "@sharadox/field-encryption-web-library/field-keyring/type";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createMemoryDatabase<AccountServerDatabase>()));
afterEach(() => memory.close());

test("applies the protection migrations, then the account ones, naming each it applied", async () => {
  expect(await migrateAccountSystem(memory.database, { keyring })).toEqual([
    ...protectionMigrations.map(({ name }) => `protection/${name}`),
    ...accountMigrations.map(({ name }) => `account/${name}`),
  ]);
  expect(await memory.database.selectFrom("account").select("id").execute()).toEqual([]);
});

test("an up-to-date database applies nothing", async () => {
  await migrateAccountSystem(memory.database, { keyring });
  expect(await migrateAccountSystem(memory.database, { keyring })).toEqual([]);
});

test("migrates a database still in index (before 0016) from a connection that looks in account first, leaving it in account", async () => {
  await migrate(memory.database, protectionMigrations, { table: "protection_migration" });
  await migrate(memory.database, accountMigrations.slice(0, 15), { table: ACCOUNT_MIGRATION_TABLE });
  // What createDatabase({ schema: "account" }) gives every connection.
  await sql`set search_path to "account", "public"`.execute(memory.database);
  expect(await migrateAccountSystem(memory.database, { keyring })).toEqual([
    "account/0016-account-schema",
    "account/0017-sub-application",
    "account/0018-role-identifier-global",
    "account/0019-passkey-and-account-key",
    "account/0020-field-encryption",
    "account/0021-declared-communication",
    "account/0022-application-closed",
  ]);
  const { rows } = await sql<{ path: string }>`select current_setting('search_path') as path`.execute(memory.database);
  expect(rows).toEqual([{ path: "account" }]);
  expect(await memory.database.selectFrom("account").select("id").execute()).toEqual([]);
  expect(await migrateAccountSystem(memory.database, { keyring })).toEqual([]);
});

test("a failed migration gives the session its search path back", async () => {
  await migrateAccountSystem(memory.database, { keyring });
  await sql`set search_path to "account", "public"`.execute(memory.database);
  await sql`update account_migration set checksum = 'edited' where name = '0001-account-model'`.execute(
    memory.database,
  );
  await expect(migrateAccountSystem(memory.database, { keyring })).rejects.toThrow(/changed/);
  const { rows } = await sql<{ path: string }>`select current_setting('search_path') as path`.execute(memory.database);
  expect(rows).toEqual([{ path: "account, public" }]);
});

test("refuses to migrate without the field keyring, saying what it needs, and changes nothing", async () => {
  for (const options of [undefined, {}, { keyring: undefined }])
    await expect(
      migrateAccountSystem(memory.database, options as unknown as { keyring: FieldKeyring }),
    ).rejects.toThrow(
      "migrateAccountSystem needs the field keyring (readFieldKeyring(): FIELD_ENCRYPTION_KEYS and FIELD_INDEX_KEY)",
    );
  const { rows } = await sql<{ found: string | null }>`select to_regclass('account_migration')::text as found`.execute(
    memory.database,
  );
  expect(rows).toEqual([{ found: null }]);
});

test("0020 encrypts the seeded accounts' Names, Identifiers and Emails, checks every value and drops the plain columns", async () => {
  const plain = await createPlainTestAccountDatabase();
  try {
    const ana = await createPlainTestAccount(plain.database, "Ana");
    const bea = await createPlainTestAccount(plain.database, "Bea.Pires");
    const database = plain.database as unknown as Kysely<AccountServerDatabase>;
    expect(await migrateAccountSystem(database, { keyring })).toEqual([
      "account/0020-field-encryption",
      "account/0021-declared-communication",
      "account/0022-application-closed",
    ]);
    const { rows } = await sql<{ column_name: string }>`select table_name || '.' || column_name as column_name
      from information_schema.columns where table_schema = 'account'
      and table_name in ('account', 'identifier', 'email', 'punishment_review')
      and column_name in ('name', 'value', 'address', 'statement')`.execute(database);
    expect(rows).toEqual([]);
    expect(await readAccount(database, { keyring, accountId: ana.accountId })).toEqual(
      expect.objectContaining({ name: "Ana", identifier: "Ana" }),
    );
    expect(await readAccount(database, { keyring, accountId: bea.accountId })).toEqual(
      expect.objectContaining({ name: "Bea.Pires", identifier: "Bea.Pires" }),
    );
    expect(await findEmailContact(database, keyring, "BEA.PIRES@example.com")).toEqual({
      contactId: bea.contactId,
      address: "bea.pires@example.com",
      accountId: bea.accountId,
    });
    const record = await sql<{ checksum: string }>`select checksum from account.account_migration
      where name = '0020-field-encryption'`.execute(database);
    expect(record.rows).toEqual([{ checksum: "code:1" }]);
    expect(await migrateAccountSystem(database, { keyring })).toEqual([]);
  } finally {
    await plain.close();
  }
});

test("0020 failing rolls everything back, its migration record included", async () => {
  const plain = await createPlainTestAccountDatabase();
  try {
    await createPlainTestAccount(plain.database, "Ana");
    const database = plain.database as unknown as Kysely<AccountServerDatabase>;
    // A keyring that can't encrypt the Emails: the Names and Identifiers before them were done in the same transaction.
    const failing: FieldKeyring = {
      currentKeyIdentifier: keyring.currentKeyIdentifier,
      keyIdentifiers: keyring.keyIdentifiers,
      hasKey: (identifier) => keyring.hasKey(identifier),
      indexKey: (column) => keyring.indexKey(column),
      encryptionKey: (column, identifier) =>
        column === "account.email.address"
          ? Promise.reject(new Error("no key for this column"))
          : keyring.encryptionKey(column, identifier),
      toJSON: () => keyring.toJSON(),
    };
    await expect(migrateAccountSystem(database, { keyring: failing })).rejects.toThrow("no key for this column");
    expect(await plain.database.selectFrom("account").select("name").execute()).toEqual([{ name: "Ana" }]);
    expect(await plain.database.selectFrom("identifier").select("value").execute()).toEqual([{ value: "Ana" }]);
    expect(await plain.database.selectFrom("email").select("address").execute()).toEqual([
      { address: "ana@example.com" },
    ]);
    const { rows } = await sql<{ name: string }>`select name from account.account_migration
      where name = '0020-field-encryption'`.execute(database);
    expect(rows).toEqual([]);
    expect(await migrateAccountSystem(database, { keyring })).toEqual([
      "account/0020-field-encryption",
      "account/0021-declared-communication",
      "account/0022-application-closed",
    ]);
  } finally {
    await plain.close();
  }
});
