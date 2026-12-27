import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import type { AccessAuthorization } from "@sharadox/account-web-library/access-create/type";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { defineAction } from "@sharadox/account-web-library/action";
import { createApplication } from "@sharadox/account-web-library/application";
import { AUTHENTICATION_FRESHNESS_SECONDS } from "@sharadox/account-web-library/access-authentication";
import { may, mayEach } from "@sharadox/account-web-library/authorization-check";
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
      roleIdentifier: "shop-index",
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
  }: { application?: string; authorizations?: AccessAuthorization[]; authenticatedAt?: Date; noAction?: boolean } = {},
) => {
  const applicationId = (
    await context.server.database
      .selectFrom("application")
      .select("id")
      .where("identifier", "=", application)
      .executeTakeFirstOrThrow()
  ).id;
  const { token } = await createAccess(context.server.database, {
    type: "application",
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
  await addAccountRole(database, { ...actor, roleIdentifier: "shop-index", accountId: ana.accountId });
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
  await addAccountRole(database, { ...actor, roleIdentifier: "shop-index", accountId: bea.accountId });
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

test("a person's sign-in Access of the parent Application works for a sub-Application's Actions; any other Access only in its own", async () => {
  const { database } = context.server;
  const created = await createApplication(database, { ownerAccountId: owner, identifier: "platform" });
  if (!created.created) throw new Error(created.reason);
  const platformId = created.applicationId;
  await database
    .insertInto("sub_application")
    .values({ application_id: platformId, parent_application_id: shopId })
    .execute();
  const actor = { actorAccountId: owner, applicationId: platformId };
  await defineAction(database, { ...actor, identifier: "job", ways: { read: { requiresAuthentication: false } } });
  await setRoleAction(database, {
    ...actor,
    roleIdentifier: "platform-index",
    actionIdentifier: "job",
    way: "read",
    effect: "permission",
  });
  const ana = await createTestAccount(database, "ana");
  await addAccountRole(database, { ...actor, roleIdentifier: "platform-index", accountId: ana.accountId });
  const job = { applicationIdentifier: "platform", actionIdentifier: "job", way: "read" } as const;
  const accessIn = async (application: string, type: "human" | "artificial-intelligence" | "application") => {
    const applicationId = (
      await database
        .selectFrom("application")
        .select("id")
        .where("identifier", "=", application)
        .executeTakeFirstOrThrow()
    ).id;
    const { token } = await createAccess(database, { type, accountId: ana.accountId, applicationId });
    return (await readAccess(database, { applicationIdentifier: application, token }))!;
  };
  expect(await may(database, { access: await accessIn("shop", "human"), ...job })).toEqual({ allowed: true });
  expect(await may(database, { access: await accessIn("platform", "human"), ...job })).toEqual({ allowed: true });
  expect(await may(database, { access: await accessIn("platform", "application"), ...job })).toEqual({ allowed: true });
  for (const access of [
    await accessIn("shop", "artificial-intelligence"),
    await accessIn("shop", "application"),
    await accessIn("blog", "human"),
  ])
    expect(await may(database, { access, ...job })).toEqual({ allowed: false, reason: "authorization" });
  // Never the other way: a sign-in on the sub-Application works only there.
  await addAccountRole(database, {
    actorAccountId: owner,
    applicationId: shopId,
    roleIdentifier: "shop-index",
    accountId: ana.accountId,
  });
  expect(await may(database, { access: await accessIn("platform", "human"), ...question, way: "read" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
  // The account's Roles in the sub-Application decide, a Prohibition first, given by a Punishment of the parent too.
  const shopActor = { actorAccountId: owner, applicationId: shopId };
  await createRole(database, { ...actor, identifier: "ban" });
  await setRoleAction(database, {
    ...actor,
    roleIdentifier: "ban",
    actionIdentifier: "job",
    way: "read",
    effect: "prohibition",
  });
  const rule = await createTestRule(database, { applicationId: shopId, identifier: "spam", punishment: "ban" });
  const { id: punishmentId } = await database
    .selectFrom("punishment")
    .select("id")
    .where("application_id", "=", shopActor.applicationId)
    .where("identifier", "=", "ban")
    .executeTakeFirstOrThrow();
  const { id: banRoleId } = await database
    .selectFrom("role")
    .select("id")
    .where("application_id", "=", platformId)
    .where("identifier", "=", "ban")
    .executeTakeFirstOrThrow();
  await database.insertInto("punishment_role").values({ punishment_id: punishmentId, role_id: banRoleId }).execute();
  await issueTestPunishment(database, { rule, contactIds: [ana.contactId] });
  expect(await may(database, { access: await accessIn("shop", "human"), ...job })).toEqual({
    allowed: false,
    reason: "prohibition",
  });
});

// A screen asks many ways at once (a menu: every area's read way): each `may` is three statements, so asking them one
// by one is three round trips to the database per way.
test("many ways at once answer each as may does, in two statements per way asked and one for the Roles", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId: shopId };
  const free = { requiresAuthentication: false } as const;
  for (const identifier of ["invoice", "refund", "coupon"])
    await defineAction(database, { ...actor, identifier, ways: { read: free, write: free } });
  await setRoleAction(database, {
    ...actor,
    roleIdentifier: "shop-index",
    actionIdentifier: "invoice",
    way: "read",
    effect: "permission",
  });
  await setRoleAction(database, {
    ...actor,
    roleIdentifier: "shop-index",
    actionIdentifier: "coupon",
    way: "write",
    effect: "prohibition",
  });
  const access = await accessOf(owner);
  const ways = [
    { actionIdentifier: "order", way: "read" },
    { actionIdentifier: "order", way: "delete" },
    { actionIdentifier: "order", way: "write" },
    { actionIdentifier: "invoice", way: "read" },
    { actionIdentifier: "invoice", way: "write" },
    { actionIdentifier: "Refund", way: "read" },
    { actionIdentifier: "coupon", way: "write" },
    { actionIdentifier: "unknown", way: "read" },
  ] as const;
  const one = await Promise.all(
    ways.map((asked) => may(database, { access, applicationIdentifier: "shop", ...asked })),
  );
  const sent: string[] = [];
  let prototype = Object.getPrototypeOf(database.getExecutor()) as Record<string, unknown> | null;
  while (prototype && !Object.hasOwn(prototype, "executeQuery")) prototype = Object.getPrototypeOf(prototype);
  const original = prototype!.executeQuery as (...input: unknown[]) => unknown;
  prototype!.executeQuery = function (this: unknown, ...input: unknown[]) {
    sent.push((input[0] as { sql: string }).sql);
    return original.apply(this, input);
  };
  let each;
  try {
    each = await mayEach(database, { access, applicationIdentifier: "shop", ways });
  } finally {
    prototype!.executeQuery = original;
  }
  expect(each).toEqual(one);
  expect(one.map((answer) => (answer.allowed ? "allowed" : answer.reason))).toEqual([
    "allowed",
    "authentication",
    "action",
    "allowed",
    "authorization",
    "authorization",
    "prohibition",
    "action",
  ]);
  // Three ways asked (read, write, delete): an Action read and a Roles' links read for each, the Roles once.
  expect(sent.length).toBeLessThanOrEqual(7);
  expect(await mayEach(database, { access, applicationIdentifier: "shop", ways: [] })).toEqual([]);
});

test("an Access marked as doing no Action (an Application's own, from client_credentials) may do none, whatever its account's Roles", async () => {
  const { database } = context.server;
  const access = await accessOf(owner, { noAction: true, authenticatedAt: new Date(0) });
  expect(access.noAction).toBe(true);
  expect((await accessOf(owner)).noAction).toBeUndefined();
  expect(await may(database, { access, ...question, way: "read" })).toEqual({
    allowed: false,
    reason: "authorization",
  });
  expect(
    await mayEach(database, {
      access,
      applicationIdentifier: "shop",
      ways: [
        { actionIdentifier: "order", way: "read" },
        { actionIdentifier: "order", way: "delete" },
      ],
      now: 1_000,
    }),
  ).toEqual([
    { allowed: false, reason: "authorization" },
    { allowed: false, reason: "authorization" },
  ]);
});

/** Closes `shop` (owner's decision, 2026-12-27): only the accounts its entry Role holds get in. */
const closeShop = async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId: shopId };
  const role = await createRole(database, { ...actor, identifier: "shop-entry" });
  if (!role.created) throw new Error(role.reason);
  await database.insertInto("role_entry").values({ role_id: role.roleId, application_id: shopId }).execute();
  await database.insertInto("application_closed").values({ application_id: shopId }).execute();
  await addAccountRole(database, { ...actor, roleIdentifier: "shop-entry", accountId: owner });
};

test("a closed Application admits only its entry Role's accounts, whatever the Access; the refusal says only closed", async () => {
  const { database } = context.server;
  const ana = (await createTestAccount(database, "ana")).accountId;
  await addAccountRole(database, {
    actorAccountId: owner,
    applicationId: shopId,
    roleIdentifier: "shop-index",
    accountId: ana,
  });
  const read = { ...question, way: "read" } as const;
  const types = ["human", "artificial-intelligence", "application"] as const;
  const accessIn = async (accountId: string, type: (typeof types)[number]) => {
    const { token } = await createAccess(database, { type, accountId, applicationId: shopId });
    return (await readAccess(database, { applicationIdentifier: "shop", token }))!;
  };
  await closeShop();
  for (const type of types) {
    expect(await may(database, { access: await accessIn(owner, type), ...read })).toEqual({ allowed: true });
    expect(await may(database, { access: await accessIn(ana, type), ...read })).toEqual({
      allowed: false,
      reason: "closed",
    });
  }
  // Every way at once, read once; an unknown Action stays `action`.
  expect(
    await mayEach(database, {
      access: await accessIn(ana, "human"),
      applicationIdentifier: "shop",
      ways: [
        { actionIdentifier: "order", way: "read" },
        { actionIdentifier: "order", way: "delete" },
        { actionIdentifier: "unknown", way: "read" },
      ],
    }),
  ).toEqual([
    { allowed: false, reason: "closed" },
    { allowed: false, reason: "closed" },
    { allowed: false, reason: "action" },
  ]);
  // Let in through the entry Role (an issued Punishment's Prohibition still wins), or the Application opened.
  await addAccountRole(database, {
    actorAccountId: owner,
    applicationId: shopId,
    roleIdentifier: "shop-entry",
    accountId: ana,
  });
  expect(await may(database, { access: await accessIn(ana, "artificial-intelligence"), ...read })).toEqual({
    allowed: true,
  });
  const carla = (await createTestAccount(database, "carla")).accountId;
  await addAccountRole(database, {
    actorAccountId: owner,
    applicationId: shopId,
    roleIdentifier: "shop-index",
    accountId: carla,
  });
  expect(await may(database, { access: await accessIn(carla, "human"), ...read })).toEqual({
    allowed: false,
    reason: "closed",
  });
  await database.deleteFrom("application_closed").where("application_id", "=", shopId).execute();
  expect(await may(database, { access: await accessIn(carla, "human"), ...read })).toEqual({ allowed: true });
});

test("a closed Application without an entry Role admits no one, and another Application's Access is refused as before", async () => {
  const { database } = context.server;
  await database.insertInto("application_closed").values({ application_id: shopId }).execute();
  expect(await may(database, { access: await accessOf(owner), ...question, way: "read" })).toEqual({
    allowed: false,
    reason: "closed",
  });
  expect(
    await may(database, { access: await accessOf(owner, { application: "blog" }), ...question, way: "read" }),
  ).toEqual({
    allowed: false,
    reason: "authorization",
  });
});
