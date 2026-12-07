import { afterEach, beforeEach, expect, test } from "vitest";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import { protectionMigrations } from "@sharadox/protection-web-library/protection-migrate";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountMigrations } from "@sharadox/account-web-library/account-migration";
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
