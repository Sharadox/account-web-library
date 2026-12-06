import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccess } from "@sharadox/account-web-library/access-creation";
import { listAccesses } from "@sharadox/account-web-library/access-list";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("an account's Accesses in force, newest first, with which is current, their Application and Actions", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  const application = await memory.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: ana.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const action = await memory.database
    .insertInto("action")
    .values({ application_id: application.id, identifier: "order" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const current = await createAccess(memory.database, {
    accountId: ana.accountId,
    applicationId: application.id,
    now: 1_000,
    expiresAt: new Date(100_000),
  });
  const key = await createAccess(memory.database, {
    accountId: ana.accountId,
    now: 2_000,
    actionIds: [action.id],
    applicationId: application.id,
  });
  await createAccess(memory.database, {
    accountId: ana.accountId,
    applicationId: await createTestApplication(memory.database, ana.accountId),
    now: 500,
    expiresAt: new Date(3_000),
  });
  await createAccess(memory.database, {
    accountId: bea.accountId,
    applicationId: await createTestApplication(memory.database, bea.accountId),
    now: 2_000,
  });
  expect(
    await listAccesses(memory.database, { accountId: ana.accountId, currentAccessId: current.accessId, now: 5_000 }),
  ).toEqual([
    {
      id: key.accessId,
      createdAt: new Date(2_000),
      expiresAt: null,
      current: false,
      applicationIdentifier: "shop",
      actions: [{ applicationIdentifier: "shop", actionIdentifier: "order" }],
    },
    {
      id: current.accessId,
      createdAt: new Date(1_000),
      expiresAt: new Date(100_000),
      current: true,
      applicationIdentifier: "shop",
      actions: [],
    },
  ]);
  expect(await listAccesses(memory.database, { accountId: bea.accountId })).toHaveLength(1);
});
