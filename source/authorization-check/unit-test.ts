import { afterEach, beforeEach, expect, test } from "vitest";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { createAccess } from "@sharadox/account-web-library/access-creation";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { defineAction } from "@sharadox/account-web-library/action";
import { createApplication } from "@sharadox/account-web-library/application";
import { AUTHENTICATION_FRESHNESS_SECONDS } from "@sharadox/account-web-library/access-authentication";
import { may } from "@sharadox/account-web-library/authorization-check";
import { grantAuthorizationGroupAction } from "@sharadox/account-web-library/authorization-group";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let shopId: string;
let orderId: string;
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  owner = (await createTestAccount(database, "owner")).accountId;
  await setUpAccountApplication(context.server, { ownerAccountId: owner });
  const shop = await createApplication(database, { ownerAccountId: owner, key: "shop" });
  if (!shop.created) throw new Error(shop.reason);
  shopId = shop.applicationId;
  const order = await defineAction(database, {
    actorAccountId: owner,
    applicationId: shopId,
    key: "order",
    requiresAuthentication: true,
  });
  if (!order.defined) throw new Error(order.reason);
  orderId = order.actionId;
  await defineAction(database, { actorAccountId: owner, applicationId: shopId, key: "browse" });
  await grantAuthorizationGroupAction(database, {
    actorAccountId: owner,
    applicationId: shopId,
    groupKey: "index",
    actionKey: "order",
  });
  await grantAuthorizationGroupAction(database, {
    actorAccountId: owner,
    applicationId: shopId,
    groupKey: "index",
    actionKey: "browse",
  });
});
afterEach(() => context.close());

const accessOf = async (
  accountId: string,
  options: Parameters<typeof createAccess>[1] extends infer O ? Partial<O> : never = {},
) => {
  const { token } = await createAccess(context.server.database, { accountId, ...options });
  return (await readAccess(context.server.database, { token }))!;
};

test("allowed what the account's groups grant; a fresh Authentication for Actions that require it", async () => {
  const { database } = context.server;
  expect(AUTHENTICATION_FRESHNESS_SECONDS).toBe(600);
  const access = await accessOf(owner, { authenticatedAt: new Date(0) });
  expect(await may(database, { access, applicationKey: "shop", actionKey: "browse" })).toEqual({ allowed: true });
  expect(await may(database, { access, applicationKey: "shop", actionKey: "order", now: 600_000 })).toEqual({
    allowed: true,
  });
  expect(await may(database, { access, applicationKey: "shop", actionKey: "order", now: 600_001 })).toEqual({
    allowed: false,
    reason: "authentication",
  });
  const never = await accessOf(owner);
  expect(await may(database, { access: never, applicationKey: "shop", actionKey: "order" })).toEqual({
    allowed: false,
    reason: "authentication",
  });
  expect(await may(database, { access, applicationKey: "shop", actionKey: "unknown" })).toEqual({
    allowed: false,
    reason: "action",
  });
  expect(await may(database, { access, applicationKey: "example", actionKey: "account-read" })).toEqual({
    allowed: true,
  });
});

test("an account not in a group granting the Action is refused", async () => {
  const { database } = context.server;
  const outsider = await createTestAccount(database, "outsider");
  const access = await accessOf(outsider.accountId);
  expect(await may(database, { access, applicationKey: "shop", actionKey: "browse" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
});

test("an Access with specific Authorizations may do only those; one given to an Application, only its Actions", async () => {
  const { database } = context.server;
  const limited = await accessOf(owner, { actionIds: [orderId], authenticatedAt: new Date() });
  expect(await may(database, { access: limited, applicationKey: "shop", actionKey: "order" })).toEqual({
    allowed: true,
  });
  expect(await may(database, { access: limited, applicationKey: "shop", actionKey: "browse" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
  const given = await accessOf(owner, { applicationId: shopId });
  expect(await may(database, { access: given, applicationKey: "shop", actionKey: "browse" })).toEqual({
    allowed: true,
  });
  expect(await may(database, { access: given, applicationKey: "example", actionKey: "account-read" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
});

test("a banned account may only do the Actions of its one screen", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana", { applicationKey: "example" });
  const rule = await database
    .insertInto("rule")
    .values({ application_id: shopId, key: "spam" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database.insertInto("rule_ban").values({ rule_id: rule.id, duration_seconds: null }).execute();
  const penalty = await database
    .insertInto("penalty")
    .values({ rule_id: rule.id, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("penalty_identifier")
    .values({ penalty_id: penalty.id, identifier_id: ana.identifierId })
    .execute();
  const access = await accessOf(ana.accountId, { authenticatedAt: new Date() });
  expect(await may(database, { access, applicationKey: "example", actionKey: "account-read" })).toEqual({
    allowed: false,
    reason: "ban",
  });
  expect(await may(database, { access, applicationKey: "example", actionKey: "ban-read" })).toEqual({ allowed: true });
  expect(await may(database, { access, applicationKey: "example", actionKey: "account-deletion" })).toEqual({
    allowed: true,
  });
});
