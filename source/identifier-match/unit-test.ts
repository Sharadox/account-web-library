import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { identifierConflict, identifierIs } from "@sharadox/account-web-library/identifier-match";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("matches an identifier column without regard to case", async () => {
  const { accountId } = await createTestAccount(memory.database, "ana");
  await memory.database.insertInto("application").values({ identifier: "Shop", owner_account_id: accountId }).execute();
  const find = (value: string) =>
    memory.database
      .selectFrom("application")
      .select("identifier")
      .where(identifierIs("application.identifier", value))
      .execute();
  expect(await find("SHOP")).toEqual([{ identifier: "Shop" }]);
  expect(await find("shop")).toEqual([{ identifier: "Shop" }]);
  expect(await find("shops")).toEqual([]);
});

test("names the unique index of an identifier column for an upsert, with or without its scope", async () => {
  const { accountId } = await createTestAccount(memory.database, "ana");
  const insert = (identifier: string) =>
    memory.database
      .insertInto("application")
      .values({ identifier, owner_account_id: accountId })
      .onConflict((conflict) => conflict.expression(identifierConflict()).doNothing())
      .execute();
  await insert("Shop");
  await insert("SHOP");
  const { id } = await memory.database.selectFrom("application").select("id").executeTakeFirstOrThrow();
  const define = (identifier: string) =>
    memory.database
      .insertInto("action")
      .values({ application_id: id, identifier })
      .onConflict((conflict) => conflict.expression(identifierConflict("application_id")).doNothing())
      .execute();
  await define("Write");
  await define("write");
  expect(await memory.database.selectFrom("application").select("identifier").execute()).toEqual([
    { identifier: "Shop" },
  ]);
  expect(await memory.database.selectFrom("action").select("identifier").execute()).toEqual([{ identifier: "Write" }]);
});
