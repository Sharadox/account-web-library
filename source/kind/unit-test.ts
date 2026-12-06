import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { findKindId, kindId } from "@sharadox/account-web-library/kind";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("a kind's row is added the first time it is used, then found without regard to case", async () => {
  const id = await kindId(memory.database, "file_area", "account");
  expect(await kindId(memory.database, "file_area", "account")).toBe(id);
  expect(await findKindId(memory.database, "file_area", "Account")).toBe(id);
  expect(await memory.database.selectFrom("file_area").select("identifier").execute()).toEqual([
    { identifier: "account" },
  ]);
  expect(await findKindId(memory.database, "communication_type", "application")).toMatch(/^[0-9a-f-]{36}$/);
  expect(await kindId(memory.database, "language", "PT-pt")).toBe(
    await findKindId(memory.database, "language", "pt-PT"),
  );
});

test("a kind that isn't there is undefined when only looked for", async () => {
  expect(await findKindId(memory.database, "communication", "newsletter")).toBeUndefined();
  expect(await findKindId(memory.database, "punishment_review_outcome", "upheld")).toMatch(/^[0-9a-f-]{36}$/);
});
