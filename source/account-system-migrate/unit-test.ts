import { afterEach, beforeEach, expect, test } from "vitest";
import { sql } from "kysely";
import { migrate } from "@sharadox/database-web-library/migration";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import { protectionMigrations } from "@sharadox/protection-web-library/protection-migrate";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { ACCOUNT_MIGRATION_TABLE, accountMigrations } from "@sharadox/account-web-library/account-migration";
import { migrateAccountSystem } from "@sharadox/account-web-library/account-system-migrate";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createMemoryDatabase<AccountServerDatabase>()));
afterEach(() => memory.close());

test("applies the protection migrations, then the account ones, naming each it applied", async () => {
  expect(await migrateAccountSystem(memory.database)).toEqual([
    ...protectionMigrations.map(({ name }) => `protection/${name}`),
    ...accountMigrations.map(({ name }) => `account/${name}`),
  ]);
  expect(await memory.database.selectFrom("account").select("id").execute()).toEqual([]);
});

test("an up-to-date database applies nothing", async () => {
  await migrateAccountSystem(memory.database);
  expect(await migrateAccountSystem(memory.database)).toEqual([]);
});

test("migrates a database still in index (before 0016) from a connection that looks in account first, leaving it in account", async () => {
  await migrate(memory.database, protectionMigrations, { table: "protection_migration" });
  await migrate(memory.database, accountMigrations.slice(0, 15), { table: ACCOUNT_MIGRATION_TABLE });
  // What createDatabase({ schema: "account" }) gives every connection.
  await sql`set search_path to "account", "public"`.execute(memory.database);
  expect(await migrateAccountSystem(memory.database)).toEqual([
    "account/0016-account-schema",
    "account/0017-sub-application",
    "account/0018-role-identifier-global",
    "account/0019-passkey-and-account-key",
  ]);
  const { rows } = await sql<{ path: string }>`select current_setting('search_path') as path`.execute(memory.database);
  expect(rows).toEqual([{ path: "account" }]);
  expect(await memory.database.selectFrom("account").select("id").execute()).toEqual([]);
  expect(await migrateAccountSystem(memory.database)).toEqual([]);
});

test("a failed migration gives the session its search path back", async () => {
  await migrateAccountSystem(memory.database);
  await sql`set search_path to "account", "public"`.execute(memory.database);
  await sql`update account_migration set checksum = 'edited' where name = '0001-account-model'`.execute(
    memory.database,
  );
  await expect(migrateAccountSystem(memory.database)).rejects.toThrow(/changed/);
  const { rows } = await sql<{ path: string }>`select current_setting('search_path') as path`.execute(memory.database);
  expect(rows).toEqual([{ path: "account, public" }]);
});
