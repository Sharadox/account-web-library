import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { sql } from "kysely";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import { migrate } from "@sharadox/database-web-library/migration";
import { protectionMigrations } from "@sharadox/protection-web-library/protection-migrate";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { ACCOUNT_MIGRATION_TABLE, accountMigrations } from "@sharadox/account-web-library/account-migration";
import { ACCOUNT_SCHEMA, findAccountSystemSchema } from "@sharadox/account-web-library/account-system-schema";
import { migrateAccountSystem } from "@sharadox/account-web-library/account-system-migrate";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createMemoryDatabase<AccountServerDatabase>()));
afterEach(() => memory.close());

test("the account system's schema is account", () => {
  expect(ACCOUNT_SCHEMA).toBe("account");
});

test("finds where the account system's migration records are: public for a new database, then index, then account", async () => {
  expect(await findAccountSystemSchema(memory.database)).toBe("public");
  await migrate(memory.database, protectionMigrations, { table: "protection_migration" });
  await migrate(memory.database, accountMigrations.slice(0, 4), { table: ACCOUNT_MIGRATION_TABLE });
  expect(await findAccountSystemSchema(memory.database)).toBe("public");
  // 0005 to 0015: everything in index, as databases were until 0016.
  await migrate(memory.database, accountMigrations.slice(0, 15), { table: ACCOUNT_MIGRATION_TABLE });
  await sql`set search_path to "account", "public"`.execute(memory.database);
  expect(await findAccountSystemSchema(memory.database)).toBe("index");
  await migrateAccountSystem(memory.database, { keyring });
  await sql`set search_path to pg_catalog`.execute(memory.database);
  expect(await findAccountSystemSchema(memory.database)).toBe(ACCOUNT_SCHEMA);
});
