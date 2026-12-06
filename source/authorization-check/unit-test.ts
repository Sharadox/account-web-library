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
import { createTestRule } from "@sharadox/account-web-library/test-rule";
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
  const shop = await createApplication(database, { ownerAccountId: owner, identifier: "shop" });
  if (!shop.created) throw new Error(shop.reason);
  shopId = shop.applicationId;
  const order = await defineAction(database, {
    actorAccountId: owner,
    applicationId: shopId,
    identifier: "order",
    requiresAuthentication: true,
  });
  if (!order.defined) throw new Error(order.reason);
  orderId = order.actionId;
  await defineAction(database, { actorAccountId: owner, applicationId: shopId, identifier: "browse" });
  await grantAuthorizationGroupAction(database, {
    actorAccountId: owner,
    applicationId: shopId,
    groupIdentifier: "index",
    actionIdentifier: "order",
  });
  await grantAuthorizationGroupAction(database, {
    actorAccountId: owner,
    applicationId: shopId,
    groupIdentifier: "index",
    actionIdentifier: "browse",
  });
});
afterEach(() => context.close());

/** An Access of an account in an Application (`shop` unless said), as `readAccess` gives it there. */
const accessOf = async (
  accountId: string,
  { application = "shop", ...options }: { application?: string; actionIds?: string[]; authenticatedAt?: Date } = {},
) => {
  const applicationId = (
    await context.server.database
      .selectFrom("application")
      .select("id")
      .where("identifier", "=", application)
      .executeTakeFirstOrThrow()
  ).id;
  const { token } = await createAccess(context.server.database, { accountId, applicationId, ...options });
  return (await readAccess(context.server.database, { applicationIdentifier: application, token }))!;
};

test("allowed what the account's groups grant; a fresh Authentication for Actions that require it", async () => {
  const { database } = context.server;
  expect(AUTHENTICATION_FRESHNESS_SECONDS).toBe(600);
  const access = await accessOf(owner, { authenticatedAt: new Date(0) });
  expect(await may(database, { access, applicationIdentifier: "shop", actionIdentifier: "browse" })).toEqual({
    allowed: true,
  });
  expect(
    await may(database, { access, applicationIdentifier: "shop", actionIdentifier: "order", now: 600_000 }),
  ).toEqual({
    allowed: true,
  });
  expect(
    await may(database, { access, applicationIdentifier: "shop", actionIdentifier: "order", now: 600_001 }),
  ).toEqual({
    allowed: false,
    reason: "authentication",
  });
  const never = await accessOf(owner);
  expect(await may(database, { access: never, applicationIdentifier: "shop", actionIdentifier: "order" })).toEqual({
    allowed: false,
    reason: "authentication",
  });
  expect(await may(database, { access, applicationIdentifier: "shop", actionIdentifier: "unknown" })).toEqual({
    allowed: false,
    reason: "action",
  });
  // An Access works only in its own Application.
  expect(await may(database, { access, applicationIdentifier: "example", actionIdentifier: "account-read" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
  const home = await accessOf(owner, { application: "example" });
  expect(
    await may(database, { access: home, applicationIdentifier: "example", actionIdentifier: "account-read" }),
  ).toEqual({ allowed: true });
});

test("an account not in a group granting the Action is refused", async () => {
  const { database } = context.server;
  const outsider = await createTestAccount(database, "outsider");
  const access = await accessOf(outsider.accountId);
  expect(await may(database, { access, applicationIdentifier: "shop", actionIdentifier: "browse" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
});

test("an Access with specific Authorizations may do only those; one given to an Application, only its Actions", async () => {
  const { database } = context.server;
  const limited = await accessOf(owner, { actionIds: [orderId], authenticatedAt: new Date() });
  expect(await may(database, { access: limited, applicationIdentifier: "shop", actionIdentifier: "order" })).toEqual({
    allowed: true,
  });
  expect(await may(database, { access: limited, applicationIdentifier: "shop", actionIdentifier: "browse" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
  const given = await accessOf(owner);
  expect(await may(database, { access: given, applicationIdentifier: "shop", actionIdentifier: "browse" })).toEqual({
    allowed: true,
  });
  expect(
    await may(database, { access: given, applicationIdentifier: "example", actionIdentifier: "account-read" }),
  ).toEqual({
    allowed: false,
    reason: "authorization",
  });
});

test("a banned account may only do the Actions of its one screen", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana", { applicationIdentifier: "example" });
  const rule = await createTestRule(database, {
    applicationId: shopId,
    identifier: "spam",
    type: "ban",
    seconds: null,
  });
  const punishment = await database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database
    .insertInto("punishment_identifier")
    .values({ punishment_id: punishment.id, identifier_id: ana.identifierId })
    .execute();
  const access = await accessOf(ana.accountId, { application: "example", authenticatedAt: new Date() });
  expect(await may(database, { access, applicationIdentifier: "example", actionIdentifier: "account-read" })).toEqual({
    allowed: false,
    reason: "ban",
  });
  expect(await may(database, { access, applicationIdentifier: "example", actionIdentifier: "ban-read" })).toEqual({
    allowed: true,
  });
  expect(
    await may(database, { access, applicationIdentifier: "example", actionIdentifier: "account-deletion" }),
  ).toEqual({
    allowed: true,
  });
});
