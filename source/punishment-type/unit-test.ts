import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { PUNISHMENT_TYPES, punishmentTypeIds } from "@sharadox/account-web-library/punishment-type";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("every Punishment type is in the database, by identifier", async () => {
  const ids = await punishmentTypeIds(memory.database);
  expect(Object.keys(ids)).toEqual([...PUNISHMENT_TYPES]);
  expect(ids.ban).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
});
