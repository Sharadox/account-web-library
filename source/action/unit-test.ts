import { afterEach, beforeEach, expect, test } from "vitest";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import { defineAction, deleteAction, listActions, setActionWays } from "@sharadox/account-web-library/action";
import { createApplication } from "@sharadox/account-web-library/application";
import { inTransaction } from "@sharadox/account-web-library/database-transaction";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let applicationId: string;
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "ana")).accountId;
  const created = await createApplication(context.server.database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
});
afterEach(() => context.close());

test("the owner defines Actions with their ways (defining again sets them exactly) and deletes them", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId };
  const order = await defineAction(database, {
    ...actor,
    identifier: "order",
    ways: { create: { requiresAuthentication: false }, read: { requiresAuthentication: false } },
  });
  if (!order.defined) throw new Error(order.reason);
  const again = await defineAction(database, {
    ...actor,
    identifier: "Order",
    ways: { create: { requiresAuthentication: true }, delete: { requiresAuthentication: true } },
  });
  expect(again).toEqual({ defined: true, actionId: order.actionId });
  await defineAction(database, { ...actor, identifier: "browse", ways: { read: { requiresAuthentication: false } } });
  expect((await listActions(database, { applicationId })).items).toEqual([
    { id: expect.any(String), identifier: "browse", ways: [{ way: "read", requiresAuthentication: false }] },
    {
      id: order.actionId,
      identifier: "order",
      ways: [
        { way: "create", requiresAuthentication: true },
        { way: "delete", requiresAuthentication: true },
      ],
    },
  ]);
  expect(await readPagesOfOne((page) => listActions(database, { applicationId, ...page }))).toEqual(
    (await listActions(database, { applicationId })).items,
  );
  expect(await deleteAction(database, { ...actor, identifier: "ORDER" })).toEqual({ deleted: true });
  expect(await deleteAction(database, { ...actor, identifier: "order" })).toEqual({ deleted: false, reason: "none" });
  expect((await listActions(database, { applicationId })).items.map(({ identifier }) => identifier)).toEqual([
    "browse",
  ]);
});

test("refuses anyone but the owner, identifiers that aren't identifiers, and an Action without a way", async () => {
  const { database } = context.server;
  const other = (await createTestAccount(database, "bea")).accountId;
  const ways = { write: { requiresAuthentication: false } };
  expect(await defineAction(database, { actorAccountId: other, applicationId, identifier: "order", ways })).toEqual({
    defined: false,
    reason: "owner",
  });
  expect(await defineAction(database, { actorAccountId: owner, applicationId, identifier: " Order", ways })).toEqual({
    defined: false,
    reason: "defined-identifier-invalid",
  });
  for (const none of [{}, { update: { requiresAuthentication: false } }, { read: undefined }])
    expect(
      await defineAction(database, {
        actorAccountId: owner,
        applicationId,
        identifier: "order",
        ways: none as never,
      }),
    ).toEqual({ defined: false, reason: "way-invalid" });
  expect(await deleteAction(database, { actorAccountId: other, applicationId, identifier: "order" })).toEqual({
    deleted: false,
    reason: "owner",
  });
});

test("the database refuses an Action left without a way", async () => {
  const { database } = context.server;
  await expect(
    database.insertInto("action").values({ application_id: applicationId, identifier: "bare" }).execute(),
  ).rejects.toThrow(/at least one way/);
  const defined = await defineAction(database, {
    actorAccountId: owner,
    applicationId,
    identifier: "order",
    ways: { read: { requiresAuthentication: false } },
  });
  if (!defined.defined) throw new Error(defined.reason);
  await expect(database.deleteFrom("action_read").execute()).rejects.toThrow(/at least one way/);
  // Setting ways on an Action inside a transaction replaces them in one go.
  await inTransaction(database, (transaction) =>
    setActionWays(transaction, defined.actionId, { write: { requiresAuthentication: true } }),
  );
  expect((await listActions(database, { applicationId })).items[0]!.ways).toEqual([
    { way: "write", requiresAuthentication: true },
  ]);
});
