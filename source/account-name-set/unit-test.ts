import { readTestNames } from "@sharadox/account-web-library/test-stored-value";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { setAccountName } from "@sharadox/account-web-library/account-name-set";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("changes the Name, tidied; refuses an invalid one", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  expect(await setAccountName(memory.database, { keyring, accountId: ana.accountId, name: "  Ana   Pires " })).toEqual({
    changed: true,
    name: "Ana Pires",
  });
  expect(await setAccountName(memory.database, { keyring, accountId: ana.accountId, name: " " })).toEqual({
    changed: false,
    reason: "name",
  });
  expect(await readTestNames(memory.database)).toEqual(["Ana Pires"]);
});
