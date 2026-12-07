import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { asActor, readActor } from "@sharadox/account-web-library/actor";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication, joinTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

const audit = (id: string) =>
  memory.database
    .selectFrom("application")
    .select(["create_at", "create_by", "last_update_at", "last_update_by"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

test("rows record when and by which Application Account they were made and last changed", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const hosting = await createTestApplication(memory.database, ana.accountId, "account");
  await joinTestApplication(memory.database, { accountId: ana.accountId, applicationId: hosting });
  const actor = { accountId: ana.accountId, applicationId: hosting };
  // A system job: nobody.
  expect(await audit(hosting)).toEqual({
    create_at: expect.any(Date),
    create_by: null,
    last_update_at: (await audit(hosting)).create_at,
    last_update_by: null,
  });
  const { applicationAccountId, shopId } = await asActor(memory.database, actor, async (database, actingId) => {
    expect(await readActor(database)).toBe(actingId);
    const shop = await database
      .insertInto("application")
      .values({ identifier: "shop", owner_account_id: ana.accountId })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { applicationAccountId: actingId, shopId: shop.id };
  });
  expect(await readActor(memory.database)).toBeNull();
  const made = await audit(shopId);
  expect(made).toEqual({
    create_at: made.create_at,
    create_by: applicationAccountId,
    last_update_at: made.create_at,
    last_update_by: applicationAccountId,
  });
  // A change by nobody: the time moves, the maker stays.
  await memory.database.updateTable("application").set({ identifier: "Shop" }).where("id", "=", shopId).execute();
  const changed = await audit(shopId);
  expect(changed.create_by).toBe(applicationAccountId);
  expect(changed.create_at).toEqual(made.create_at);
  expect(changed.last_update_by).toBeNull();
  // An update that changes nothing is no change; a made-up maker or time is not kept.
  await asActor(memory.database, actor, (database) =>
    database
      .updateTable("application")
      .set({ identifier: "Shop", create_at: new Date(0) })
      .where("id", "=", shopId)
      .execute(),
  );
  expect((await audit(shopId)).create_at).toEqual(made.create_at);
  expect((await audit(shopId)).last_update_by).toBe(applicationAccountId);
  // The Application Account going leaves the rows, nobody named, without counting as a change.
  const before = await audit(shopId);
  await memory.database.deleteFrom("application_account").where("id", "=", applicationAccountId).execute();
  expect(await audit(shopId)).toEqual({ ...before, create_by: null, last_update_by: null });
});

test("runs inside a transaction already open; an account without an Application Account there can't act", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const hosting = await createTestApplication(memory.database, ana.accountId, "account");
  await expect(
    asActor(memory.database, { accountId: ana.accountId, applicationId: hosting }, async () => "never"),
  ).rejects.toThrow(/no Application Account/);
  await joinTestApplication(memory.database, { accountId: ana.accountId, applicationId: hosting });
  const result = await inTransaction(memory.database, (transaction) =>
    asActor(transaction, { accountId: ana.accountId, applicationId: hosting }, async (database, actingId) => {
      expect(database).toBe(transaction);
      return readActor(database).then((read) => read === actingId);
    }),
  );
  expect(result).toBe(true);
});
