import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { sql } from "kysely";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import { migrate } from "@sharadox/database-web-library/migration";
import { protectionMigrations } from "@sharadox/protection-web-library/protection-migrate";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { ACCOUNT_MIGRATION_TABLE, accountMigrations } from "@sharadox/account-web-library/account-migration";
import { checkAccountSystemMigrations } from "@sharadox/account-web-library/account-system-migration-check";
import { migrateAccountSystem } from "@sharadox/account-web-library/account-system-migrate";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createMemoryDatabase<AccountServerDatabase>()));
afterEach(() => memory.close());

const every = [
  ...protectionMigrations.map(({ name }) => `protection/${name}`),
  ...accountMigrations.map(({ name }) => `account/${name}`),
];

test("an empty database has every migration pending, and nothing is changed by looking", async () => {
  expect(await checkAccountSystemMigrations(memory.database)).toEqual({ pending: every, unknown: [] });
  const { rows } = await sql`select to_regclass('account_migration') as found`.execute(memory.database);
  expect(rows).toEqual([{ found: null }]);
});

test("an up-to-date database has nothing pending", async () => {
  await migrateAccountSystem(memory.database, { keyring });
  expect(await checkAccountSystemMigrations(memory.database)).toEqual({ pending: [], unknown: [] });
});

test("the migrations not applied yet are pending; the ones only the database knows (a newer branch's) are unknown", async () => {
  await migrate(memory.database, protectionMigrations, { table: "protection_migration" });
  await migrate(memory.database, accountMigrations.slice(0, 3), { table: ACCOUNT_MIGRATION_TABLE });
  await sql`insert into account_migration (name, checksum) values ('9999-from-elsewhere', 'x')`.execute(
    memory.database,
  );
  expect(await checkAccountSystemMigrations(memory.database)).toEqual({
    pending: accountMigrations.slice(3).map(({ name }) => `account/${name}`),
    unknown: ["account/9999-from-elsewhere"],
  });
});

test("reads the records where they are, whatever the session's search path: index before 0016, account after", async () => {
  await migrate(memory.database, protectionMigrations, { table: "protection_migration" });
  await migrate(memory.database, accountMigrations.slice(0, 15), { table: ACCOUNT_MIGRATION_TABLE });
  await sql`set search_path to "account", "public"`.execute(memory.database);
  expect(await checkAccountSystemMigrations(memory.database)).toEqual({
    pending: [
      "account/0016-account-schema",
      "account/0017-sub-application",
      "account/0018-role-identifier-global",
      "account/0019-passkey-and-account-key",
      "account/0020-field-encryption",
      "account/0021-declared-communication",
      "account/0022-application-closed",
    ],
    unknown: [],
  });
  await migrateAccountSystem(memory.database, { keyring });
  await sql`set search_path to pg_catalog`.execute(memory.database);
  expect(await checkAccountSystemMigrations(memory.database)).toEqual({ pending: [], unknown: [] });
});
