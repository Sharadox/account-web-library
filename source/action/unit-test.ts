import { afterEach, beforeEach, expect, test } from "vitest";
import { defineAction, deleteAction, listActions } from "@sharadox/account-web-library/action";
import { createApplication } from "@sharadox/account-web-library/application";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let applicationId: string;
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "ana")).accountId;
  const created = await createApplication(context.server.database, { ownerAccountId: owner, key: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
});
afterEach(() => context.close());

test("the owner defines Actions (defining again changes whether they require Authentication) and deletes them", async () => {
  const { database } = context.server;
  const order = await defineAction(database, { actorAccountId: owner, applicationId, key: "order" });
  if (!order.defined) throw new Error(order.reason);
  const again = await defineAction(database, {
    actorAccountId: owner,
    applicationId,
    key: "order",
    requiresAuthentication: true,
  });
  expect(again).toEqual({ defined: true, actionId: order.actionId });
  await defineAction(database, { actorAccountId: owner, applicationId, key: "browse" });
  expect(await listActions(database, { applicationId })).toEqual([
    { id: expect.any(String), key: "browse", requiresAuthentication: false },
    { id: order.actionId, key: "order", requiresAuthentication: true },
  ]);
  expect(await deleteAction(database, { actorAccountId: owner, applicationId, key: "order" })).toEqual({
    deleted: true,
  });
  expect(await deleteAction(database, { actorAccountId: owner, applicationId, key: "order" })).toEqual({
    deleted: false,
    reason: "none",
  });
  expect((await listActions(database, { applicationId })).map(({ key }) => key)).toEqual(["browse"]);
});

test("refuses anyone but the owner, and keys that aren't keys", async () => {
  const { database } = context.server;
  const other = (await createTestAccount(database, "bea")).accountId;
  expect(await defineAction(database, { actorAccountId: other, applicationId, key: "order" })).toEqual({
    defined: false,
    reason: "owner",
  });
  expect(await defineAction(database, { actorAccountId: owner, applicationId, key: "Order" })).toEqual({
    defined: false,
    reason: "key-invalid",
  });
  expect(await deleteAction(database, { actorAccountId: other, applicationId, key: "order" })).toEqual({
    deleted: false,
    reason: "owner",
  });
});
