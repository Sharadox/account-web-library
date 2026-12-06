import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccess } from "@sharadox/account-web-library/access-creation";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("reads the Access a token gives in its Application, with its specific Authorizations", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId, "Shop");
  const action = await memory.database
    .insertInto("action")
    .values({ application_id: applicationId, identifier: "order" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const plain = await createAccess(memory.database, { accountId: ana.accountId, applicationId, now: 1_000 });
  expect(await readAccess(memory.database, { token: plain.token, applicationIdentifier: "shop", now: 2_000 })).toEqual({
    id: plain.accessId,
    accountId: ana.accountId,
    createdAt: new Date(1_000),
    expiresAt: null,
    authenticatedAt: null,
    actionIds: [],
    applicationId,
  });
  const given = await createAccess(memory.database, {
    accountId: ana.accountId,
    actionIds: [action.id],
    applicationId,
    expiresAt: new Date(Date.now() + 60_000),
  });
  expect(await readAccess(memory.database, { token: given.token, applicationIdentifier: "Shop" })).toMatchObject({
    actionIds: [action.id],
    applicationId,
  });
});

test("an Access works only in its own Application", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const shop = await createTestApplication(memory.database, ana.accountId, "shop");
  await createTestApplication(memory.database, ana.accountId, "blog");
  const access = await createAccess(memory.database, { accountId: ana.accountId, applicationId: shop });
  expect(await readAccess(memory.database, { token: access.token, applicationIdentifier: "shop" })).toBeDefined();
  expect(await readAccess(memory.database, { token: access.token, applicationIdentifier: "blog" })).toBeUndefined();
  expect(await readAccess(memory.database, { token: access.token, applicationIdentifier: "none" })).toBeUndefined();
});

test("an expired, unknown or empty token gives none", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  const access = await createAccess(memory.database, {
    accountId: ana.accountId,
    applicationId,
    expiresAt: new Date(5_000),
  });
  const read = (token: string, now?: number) =>
    readAccess(memory.database, { token, applicationIdentifier: "example", ...(now === undefined ? {} : { now }) });
  expect(await read(access.token, 4_999)).toBeDefined();
  expect(await read(access.token, 5_000)).toBeUndefined();
  expect(await read("unknown")).toBeUndefined();
  expect(await read("")).toBeUndefined();
});
