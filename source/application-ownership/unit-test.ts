import { afterEach, beforeEach, expect, test } from "vitest";
import { ownedApplication } from "@sharadox/account-web-library/application-ownership";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("an application the account owns, or nothing", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "ana");
  const bea = await createTestAccount(database, "bea");
  const { id } = await database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: ana.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(await ownedApplication(database, { accountId: ana.accountId, applicationId: id })).toEqual({
    id,
    identifier: "shop",
  });
  expect(await ownedApplication(database, { accountId: bea.accountId, applicationId: id })).toBeUndefined();
  expect(await ownedApplication(database, { accountId: ana.accountId, applicationId: "not-an-id" })).toBeUndefined();
});
