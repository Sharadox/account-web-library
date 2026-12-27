import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { readAccount } from "@sharadox/account-web-library/account-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("an account's Name, Identifier and creation date; undefined for an unknown account", async () => {
  const ana = await createTestAccount(memory.database, "Ana", { now: 1_000 });
  expect(await readAccount(memory.database, { keyring, accountId: ana.accountId })).toEqual({
    id: ana.accountId,
    name: "Ana",
    identifier: "Ana",
    createdAt: new Date(1_000),
  });
  expect(
    await readAccount(memory.database, { keyring, accountId: "00000000-0000-7000-8000-000000000000" }),
  ).toBeUndefined();
});
