import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { changeAccountName } from "@sharadox/account-web-library/account-name-change";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("changes the Name, tidied; refuses an invalid one", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  expect(await changeAccountName(memory.database, { accountId: ana.accountId, name: "  Ana   Pires " })).toEqual({
    changed: true,
    name: "Ana Pires",
  });
  expect(await changeAccountName(memory.database, { accountId: ana.accountId, name: " " })).toEqual({
    changed: false,
    reason: "name",
  });
  expect(await memory.database.selectFrom("account").select("name").execute()).toEqual([{ name: "Ana Pires" }]);
});
