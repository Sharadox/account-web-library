import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { syncPublicClient } from "@sharadox/account-web-library/public-client";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";

let memory: MemoryDatabase<AccountDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("anyone's program: never trusted, kept as declared, however often it runs", async () => {
  await syncPublicClient(memory.database, { key: "robot", name: "Robot" });
  await syncPublicClient(memory.database, { key: "robot", name: "A Robot" });
  expect(await memory.database.selectFrom("client").selectAll().execute()).toEqual([
    expect.objectContaining({ key: "robot", name: "A Robot", trusted: false, application_id: null, public_key: null }),
  ]);
});

test("an application's client is never taken over", async () => {
  await createTestClient(memory.database);
  await expect(syncPublicClient(memory.database, { key: "platform", name: "Robot" })).rejects.toThrow("platform");
  expect(await memory.database.selectFrom("client").select(["name", "trusted"]).execute()).toEqual([
    { name: "Platform", trusted: true },
  ]);
});
