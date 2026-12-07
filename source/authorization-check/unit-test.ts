import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import type { AccessAuthorization } from "@sharadox/account-web-library/access-create/type";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { defineAction } from "@sharadox/account-web-library/action";
import { createApplication } from "@sharadox/account-web-library/application";
import { AUTHENTICATION_FRESHNESS_SECONDS } from "@sharadox/account-web-library/access-authentication";
import { may } from "@sharadox/account-web-library/authorization-check";
import { addAccountRole, createRole, setRoleAction } from "@sharadox/account-web-library/role";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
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
  for (const identifier of ["shop", "blog"]) {
    const created = await createApplication(database, { ownerAccountId: owner, identifier });
    if (!created.created) throw new Error(created.reason);
    if (identifier === "shop") shopId = created.applicationId;
  }
  const actor = { actorAccountId: owner, applicationId: shopId };
  const order = await defineAction(database, {
    ...actor,
    identifier: "order",
    ways: { read: { requiresAuthentication: false }, delete: { requiresAuthentication: true } },
  });
  if (!order.defined) throw new Error(order.reason);
  orderId = order.actionId;
  for (const way of ["read", "delete"] as const)
    await setRoleAction(database, {
      ...actor,
      roleIdentifier: "index",
      actionIdentifier: "order",
      way,
      effect: "permission",
    });
});
afterEach(() => context.close());

/** An Access of an account in an Application (`shop` unless said), as `readAccess` gives it there. */
const accessOf = async (
  accountId: string,
  {
    application = "shop",
    ...options
  }: { application?: string; authorizations?: AccessAuthorization[]; authenticatedAt?: Date } = {},
) => {
  const applicationId = (
    await context.server.database
      .selectFrom("application")
      .select("id")
      .where("identifier", "=", application)
      .executeTakeFirstOrThrow()
  ).id;
  const { token } = await createAccess(context.server.database, {
    kind: "application",
    accountId,
    applicationId,
    ...options,
  });
  return (await readAccess(context.server.database, { applicationIdentifier: application, token }))!;
};

const question = { applicationIdentifier: "shop", actionIdentifier: "order" } as const;

test("allowed what the account's Roles permit; a fresh Authentication for ways that require it", async () => {
  const { database } = context.server;
  expect(AUTHENTICATION_FRESHNESS_SECONDS).toBe(600);
  const access = await accessOf(owner, { authenticatedAt: new Date(0) });
  expect(await may(database, { access, ...question, way: "read" })).toEqual({ allowed: true });
  expect(await may(database, { access, ...question, way: "delete", now: 600_000 })).toEqual({ allowed: true });
  expect(await may(database, { access, ...question, way: "delete", now: 600_001 })).toEqual({
    allowed: false,
    reason: "authentication",
  });
  const never = await accessOf(owner);
  expect(await may(database, { access: never, ...question, way: "delete" })).toEqual({
    allowed: false,
    reason: "authentication",
  });
  expect(await may(database, { access, ...question, actionIdentifier: "unknown", way: "read" })).toEqual({
    allowed: false,
    reason: "action",
  });
  expect(await may(database, { access, ...question, way: "write" })).toEqual({ allowed: false, reason: "action" });
  // An Access works only in its own Application.
  const elsewhere = await accessOf(owner, { application: "blog" });
  expect(await may(database, { access: elsewhere, ...question, way: "read" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
});

test("an account without a Role permitting the way is refused", async () => {
  const { database } = context.server;
  const outsider = await createTestAccount(database, "outsider");
  const access = await accessOf(outsider.accountId);
  expect(await may(database, { access, ...question, way: "read" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
});

test("an Access with specific Authorizations may do only those ways", async () => {
  const { database } = context.server;
  const limited = await accessOf(owner, {
    authorizations: [{ actionId: orderId, way: "delete" }],
    authenticatedAt: new Date(),
  });
  expect(await may(database, { access: limited, ...question, way: "delete" })).toEqual({ allowed: true });
  expect(await may(database, { access: limited, ...question, way: "read" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
});

test("a Prohibition beats any Permission, whether given by hand or by an issued Punishment in force", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId: shopId };
  const ana = await createTestAccount(database, "ana");
  await addAccountRole(database, { ...actor, roleIdentifier: "index", accountId: ana.accountId });
  await createRole(database, { ...actor, identifier: "readers" });
  await setRoleAction(database, {
    ...actor,
    roleIdentifier: "readers",
    actionIdentifier: "order",
    way: "read",
    effect: "prohibition",
  });
  const access = await accessOf(ana.accountId);
  expect(await may(database, { access, ...question, way: "read" })).toEqual({ allowed: true });
  await addAccountRole(database, { ...actor, roleIdentifier: "readers", accountId: ana.accountId });
  expect(await may(database, { access, ...question, way: "read" })).toEqual({
    allowed: false,
    reason: "prohibition",
  });
  // A Punishment's Role, while it is in force.
  const bea = await createTestAccount(database, "bea");
  await addAccountRole(database, { ...actor, roleIdentifier: "index", accountId: bea.accountId });
  const rule = await createTestRule(database, { applicationId: shopId, identifier: "spam", punishment: "readers" });
  await issueTestPunishment(database, { rule, contactIds: [bea.contactId], endsAt: new Date(10_000) });
  const beaAccess = await accessOf(bea.accountId);
  expect(await may(database, { access: beaAccess, ...question, way: "read", now: 5_000 })).toEqual({
    allowed: false,
    reason: "prohibition",
  });
  expect(await may(database, { access: beaAccess, ...question, way: "read", now: 10_000 })).toEqual({
    allowed: true,
  });
});
