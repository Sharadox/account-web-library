import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { hashAccessToken } from "@sharadox/account-web-library/access-token";
import { accessTypeOf } from "@sharadox/account-web-library/access-type";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAction, createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("a random token, of which only the hash is stored; no expiration unless given", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  const access = await createAccess(memory.database, {
    type: "application",
    accountId: ana.accountId,
    applicationId,
    now: 1_000,
  });
  expect(access.token).toMatch(/^[\w-]{43}$/);
  const row = await memory.database
    .selectFrom("access")
    .select(["id", "account_id", "token_hash", "created_at", "application_id"])
    .executeTakeFirstOrThrow();
  expect(row).toEqual({
    id: access.accessId,
    account_id: ana.accountId,
    token_hash: hashAccessToken(access.token),
    created_at: new Date(1_000),
    application_id: applicationId,
  });
  expect(await memory.database.selectFrom("access_expiry").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("access_authentication").selectAll().execute()).toEqual([]);
});

test("specific Authorizations (ways of Actions), an expiration and a fresh Authentication when given", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId, "shop");
  const order = await createTestAction(memory.database, {
    applicationId,
    identifier: "order",
    ways: ["read", "delete"],
  });
  const { accessId } = await createAccess(memory.database, {
    type: "application",
    accountId: ana.accountId,
    expiresAt: new Date(5_000),
    now: 0,
    authorizations: [
      { actionId: order, way: "read" },
      { actionId: order, way: "read" },
      { actionId: order, way: "delete" },
    ],
    applicationId,
    authenticatedAt: new Date(2_000),
  });
  expect(await memory.database.selectFrom("access_action_read").select("access_id").execute()).toEqual([
    { access_id: accessId },
  ]);
  expect(await memory.database.selectFrom("access_action_delete").select("access_id").execute()).toEqual([
    { access_id: accessId },
  ]);
  expect(await memory.database.selectFrom("access_expiry").select(["access_id", "expires_at"]).execute()).toEqual([
    { access_id: accessId, expires_at: new Date(5_000) },
  ]);
  expect(
    await memory.database.selectFrom("access_authentication").select(["access_id", "authenticated_at"]).execute(),
  ).toEqual([{ access_id: accessId, authenticated_at: new Date(2_000) }]);
  // A way the Action doesn't have: nothing is made.
  await expect(
    createAccess(memory.database, {
      type: "application",
      accountId: ana.accountId,
      applicationId,
      authorizations: [{ actionId: order, way: "write" }],
    }),
  ).rejects.toThrow(/no write way/);
  expect(await memory.database.selectFrom("access").selectAll().execute()).toHaveLength(1);
});

test("every Access is made with its one type, a row of its type's table", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  const types = async () =>
    (
      await memory.database
        .selectFrom("access")
        .select(accessTypeOf("access.id").as("type"))
        .orderBy("access.id")
        .execute()
    ).map(({ type }) => type);
  for (const type of ["human", "artificial-intelligence", "application"] as const)
    await createAccess(memory.database, { type, accountId: ana.accountId, applicationId });
  expect(await types()).toEqual(["human", "artificial-intelligence", "application"]);
  for (const table of ["access_human", "access_artificial_intelligence", "access_application"] as const)
    expect(await memory.database.selectFrom(table).select("access_id").execute()).toHaveLength(1);
  // A type that isn't one: nothing is made.
  await expect(
    createAccess(memory.database, { type: "robot" as "human", accountId: ana.accountId, applicationId }),
  ).rejects.toThrow("robot is no type of Access");
  expect(await types()).toHaveLength(3);
});
