import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("starts a transaction, or joins the one it is given; all or nothing", async () => {
  await expect(
    inTransaction(memory.database, async (transaction) => {
      expect(transaction.isTransaction).toBe(true);
      await transaction.insertInto("contact").defaultValues().execute();
      throw new Error("stop");
    }),
  ).rejects.toThrow("stop");
  expect(await memory.database.selectFrom("contact").select("id").execute()).toEqual([]);
  const count = await memory.database.transaction().execute((outer) =>
    inTransaction<AccountServerDatabase, number>(outer, async (inner) => {
      expect(inner).toBe(outer);
      return 1;
    }),
  );
  expect(count).toBe(1);
});
