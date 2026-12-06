import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccess } from "@sharadox/account-web-library/access-creation";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("reads the Access a token gives, with its specific Authorizations and Application", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const application = await memory.database
    .insertInto("application")
    .values({ key: "shop", owner_account_id: ana.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const action = await memory.database
    .insertInto("action")
    .values({ application_id: application.id, key: "order" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const plain = await createAccess(memory.database, { accountId: ana.accountId, now: 1_000 });
  expect(await readAccess(memory.database, { token: plain.token, now: 2_000 })).toEqual({
    id: plain.accessId,
    accountId: ana.accountId,
    createdAt: new Date(1_000),
    expiresAt: null,
    authenticatedAt: null,
    actionIds: [],
    applicationId: null,
  });
  const given = await createAccess(memory.database, {
    accountId: ana.accountId,
    actionIds: [action.id],
    applicationId: application.id,
    expiresAt: new Date(Date.now() + 60_000),
  });
  expect(await readAccess(memory.database, { token: given.token })).toMatchObject({
    actionIds: [action.id],
    applicationId: application.id,
  });
});

test("an expired, unknown or empty token gives none", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const access = await createAccess(memory.database, { accountId: ana.accountId, expiresAt: new Date(5_000) });
  expect(await readAccess(memory.database, { token: access.token, now: 4_999 })).toBeDefined();
  expect(await readAccess(memory.database, { token: access.token, now: 5_000 })).toBeUndefined();
  expect(await readAccess(memory.database, { token: "unknown" })).toBeUndefined();
  expect(await readAccess(memory.database, { token: "" })).toBeUndefined();
});
