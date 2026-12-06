import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("an Application owned by an account, example by default", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const example = await createTestApplication(memory.database, ana.accountId);
  const shop = await createTestApplication(memory.database, ana.accountId, "shop");
  expect(await createTestApplication(memory.database, ana.accountId, "SHOP")).toBe(shop);
  expect(
    await memory.database.selectFrom("application").select(["id", "identifier"]).orderBy("identifier").execute(),
  ).toEqual([
    { id: example, identifier: "example" },
    { id: shop, identifier: "shop" },
  ]);
});
