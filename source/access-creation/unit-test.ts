import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccess } from "@sharadox/account-web-library/access-creation";
import { hashAccessToken } from "@sharadox/account-web-library/access-token";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("a random token, of which only the hash is stored; no expiration unless given", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, ana.accountId);
  const access = await createAccess(memory.database, { accountId: ana.accountId, applicationId, now: 1_000 });
  expect(access.token).toMatch(/^[\w-]{43}$/);
  const row = await memory.database.selectFrom("access").selectAll().executeTakeFirstOrThrow();
  expect(row).toEqual({
    id: access.accessId,
    account_id: ana.accountId,
    token_hash: hashAccessToken(access.token),
    created_at: new Date(1_000),
    application_id: applicationId,
    expires_at: null,
    authenticated_at: null,
  });
});

test("specific Authorizations, an expiration, an Application and a fresh Authentication when given", async () => {
  const ana = await createTestAccount(memory.database, "ana");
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
  const { accessId } = await createAccess(memory.database, {
    accountId: ana.accountId,
    expiresAt: new Date(5_000),
    actionIds: [action.id],
    applicationId: application.id,
    authenticatedAt: new Date(2_000),
  });
  expect(await memory.database.selectFrom("access_action").select(["access_id", "action_id"]).execute()).toEqual([
    { access_id: accessId, action_id: action.id },
  ]);
  const row = await memory.database
    .selectFrom("access")
    .select(["application_id", "expires_at", "authenticated_at"])
    .executeTakeFirstOrThrow();
  expect(row).toEqual({
    application_id: application.id,
    expires_at: new Date(5_000),
    authenticated_at: new Date(2_000),
  });
});
