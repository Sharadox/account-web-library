import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { readLastActiveDay } from "@sharadox/account-web-library/account-activity";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAction, createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("reads the Access a token gives in its Application, with its specific Authorizations", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId, "Shop");
  const order = await createTestAction(memory.database, {
    applicationId,
    identifier: "order",
    ways: ["read", "delete"],
  });
  const plain = await createAccess(memory.database, {
    type: "application",
    accountId: ana.accountId,
    applicationId,
    now: 1_000,
  });
  expect(await readAccess(memory.database, { token: plain.token, applicationIdentifier: "shop", now: 2_000 })).toEqual({
    id: plain.accessId,
    accountId: ana.accountId,
    createdAt: new Date(1_000),
    expiresAt: null,
    authenticatedAt: null,
    authorizations: [],
    applicationId,
    type: "application",
  });
  const given = await createAccess(memory.database, {
    type: "artificial-intelligence",
    accountId: ana.accountId,
    authorizations: [
      { actionId: order, way: "delete" },
      { actionId: order, way: "read" },
    ],
    applicationId,
    expiresAt: new Date(Date.now() + 60_000),
    authenticatedAt: new Date(3_000),
  });
  expect(await readAccess(memory.database, { token: given.token, applicationIdentifier: "Shop" })).toMatchObject({
    authorizations: [
      { actionId: order, way: "read" },
      { actionId: order, way: "delete" },
    ],
    authenticatedAt: new Date(3_000),
    applicationId,
    type: "artificial-intelligence",
  });
});

test("an Access works only in its own Application", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const shop = await createTestApplication(memory.database, ana.accountId, "shop");
  await createTestApplication(memory.database, ana.accountId, "blog");
  const access = await createAccess(memory.database, {
    type: "application",
    accountId: ana.accountId,
    applicationId: shop,
  });
  expect(await readAccess(memory.database, { token: access.token, applicationIdentifier: "shop" })).toBeDefined();
  expect(await readAccess(memory.database, { token: access.token, applicationIdentifier: "blog" })).toBeUndefined();
  expect(await readAccess(memory.database, { token: access.token, applicationIdentifier: "none" })).toBeUndefined();
});

test("an expired, unknown or empty token gives none", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  const access = await createAccess(memory.database, {
    type: "application",
    accountId: ana.accountId,
    applicationId,
    expiresAt: new Date(5_000),
    now: 0,
  });
  const read = (token: string, now?: number) =>
    readAccess(memory.database, { token, applicationIdentifier: "example", ...(now === undefined ? {} : { now }) });
  expect(await read(access.token, 4_999)).toBeDefined();
  expect(await read(access.token, 5_000)).toBeUndefined();
  expect(await read("unknown")).toBeUndefined();
  expect(await read("")).toBeUndefined();
});

test("using an Access records the account's activity, writing only the first time each day", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId, "shop");
  const access = await createAccess(memory.database, { type: "application", accountId: ana.accountId, applicationId });
  const writes: string[] = [];
  const counted = memory.database.withPlugin({
    transformQuery: ({ node }) => {
      if (node.kind !== "SelectQueryNode") writes.push(node.kind);
      return node;
    },
    transformResult: async ({ result }) => result,
  });
  const now = Date.UTC(2030, 2, 10, 12);
  await readAccess(counted, { token: access.token, applicationIdentifier: "shop", now });
  expect(await readLastActiveDay(memory.database, { accountId: ana.accountId })).toBe("2030-03-10");
  expect(writes).toHaveLength(1);
  await readAccess(counted, { token: access.token, applicationIdentifier: "shop", now: now + 3_600_000 });
  expect(writes).toHaveLength(1);
  await readAccess(counted, { token: access.token, applicationIdentifier: "shop", now: now + 86_400_000 });
  expect(writes).toHaveLength(2);
  expect(await readLastActiveDay(memory.database, { accountId: ana.accountId })).toBe("2030-03-11");
});
