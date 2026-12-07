import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { listAccesses } from "@sharadox/account-web-library/access-list";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAction, createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("an account's Accesses in force, newest first, with which is current, their kind, Application and Actions", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  const application = await memory.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: ana.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const order = await createTestAction(memory.database, {
    applicationId: application.id,
    identifier: "order",
    ways: ["read", "delete"],
  });
  const browse = await createTestAction(memory.database, { applicationId: application.id, identifier: "browse" });
  const current = await createAccess(memory.database, {
    kind: "human",
    accountId: ana.accountId,
    applicationId: application.id,
    now: 1_000,
    expiresAt: new Date(100_000),
  });
  const key = await createAccess(memory.database, {
    kind: "artificial-intelligence",
    accountId: ana.accountId,
    now: 2_000,
    authorizations: [
      { actionId: order, way: "delete" },
      { actionId: browse, way: "write" },
      { actionId: order, way: "read" },
    ],
    applicationId: application.id,
  });
  await createAccess(memory.database, {
    kind: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(memory.database, ana.accountId),
    now: 500,
    expiresAt: new Date(3_000),
  });
  await createAccess(memory.database, {
    kind: "application",
    accountId: bea.accountId,
    applicationId: await createTestApplication(memory.database, bea.accountId),
    now: 2_000,
  });
  expect(
    await listAccesses(memory.database, { accountId: ana.accountId, currentAccessId: current.accessId, now: 5_000 }),
  ).toEqual({
    nextCursor: null,
    items: [
      {
        id: key.accessId,
        createdAt: new Date(2_000),
        expiresAt: null,
        current: false,
        kind: "artificial-intelligence",
        applicationIdentifier: "shop",
        actions: [
          { applicationIdentifier: "shop", actionIdentifier: "browse", way: "write" },
          { applicationIdentifier: "shop", actionIdentifier: "order", way: "read" },
          { applicationIdentifier: "shop", actionIdentifier: "order", way: "delete" },
        ],
      },
      {
        id: current.accessId,
        createdAt: new Date(1_000),
        expiresAt: new Date(100_000),
        current: true,
        kind: "human",
        applicationIdentifier: "shop",
        actions: [],
      },
    ],
  });
  expect((await listAccesses(memory.database, { accountId: bea.accountId })).items).toHaveLength(1);
});

test("Accesses come a page at a time, newest first, each with only its own Actions", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  const browse = await createTestAction(memory.database, { applicationId, identifier: "browse" });
  const older = await createAccess(memory.database, {
    kind: "application",
    accountId: ana.accountId,
    applicationId,
    now: 1_000,
  });
  const newer = await createAccess(memory.database, {
    kind: "application",
    accountId: ana.accountId,
    applicationId,
    now: 2_000,
    authorizations: [{ actionId: browse, way: "write" }],
  });
  const first = await listAccesses(memory.database, { accountId: ana.accountId, limit: 1 });
  expect(first.items.map(({ id, actions }) => [id, actions.length])).toEqual([[newer.accessId, 1]]);
  const second = await listAccesses(memory.database, { accountId: ana.accountId, cursor: first.nextCursor });
  expect(second).toEqual({ items: [expect.objectContaining({ id: older.accessId, actions: [] })], nextCursor: null });
});
