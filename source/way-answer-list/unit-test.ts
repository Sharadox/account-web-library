import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import type { AccessAuthorization } from "@sharadox/account-web-library/access-create/type";
import { readAccess } from "@sharadox/account-web-library/access-read";
import type { Access } from "@sharadox/account-web-library/access-read/type";
import { defineAction, listActions } from "@sharadox/account-web-library/action";
import { createApplication } from "@sharadox/account-web-library/application";
import { may } from "@sharadox/account-web-library/authorization-check";
import { addAccountRole, createRole, setRoleAction } from "@sharadox/account-web-library/role";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { listWayAnswers } from "@sharadox/account-web-library/way-answer-list";

let context: TestServer;
let owner: string;
let shopId: string;
const free = { requiresAuthentication: false } as const;
const authenticated = { requiresAuthentication: true } as const;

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
  await defineAction(database, { ...actor, identifier: "order", ways: { read: free, delete: authenticated } });
  await defineAction(database, { ...actor, identifier: "basket", ways: { create: free, write: free } });
  await defineAction(database, { ...actor, identifier: "secret", ways: { read: free } });
  for (const [actionIdentifier, way] of [
    ["order", "read"],
    ["order", "delete"],
    ["basket", "create"],
    ["basket", "write"],
  ] as const)
    await setRoleAction(database, {
      ...actor,
      roleIdentifier: "shop-index",
      actionIdentifier,
      way,
      effect: "permission",
    });
  await createRole(database, { ...actor, identifier: "careful" });
  await setRoleAction(database, {
    ...actor,
    roleIdentifier: "careful",
    actionIdentifier: "basket",
    way: "write",
    effect: "prohibition",
  });
});
afterEach(() => context.close());

const accessOf = async (
  accountId: string,
  options: { application?: string; authorizations?: AccessAuthorization[]; authenticatedAt?: Date } = {},
): Promise<Access> => {
  const { application = "shop", ...rest } = options;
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
    ...rest,
  });
  return (await readAccess(context.server.database, { applicationIdentifier: application, token }))!;
};

/** What `may` answers for every way of every Action of the Application, one by one. */
const oneByOne = async (access: Access, applicationIdentifier: string, now: number) => {
  const { database } = context.server;
  const application = await database
    .selectFrom("application")
    .select("id")
    .where("identifier", "=", applicationIdentifier)
    .executeTakeFirstOrThrow();
  const answers = [];
  for (const action of (await listActions(database, { applicationId: application.id })).items)
    for (const { way } of action.ways)
      answers.push({
        actionIdentifier: action.identifier,
        way,
        ...(await may(database, { access, applicationIdentifier, actionIdentifier: action.identifier, way, now })),
      });
  return answers;
};

test("every way of every Action of the Application, answered as may answers each, in one go", async () => {
  const { database } = context.server;
  const bea = await createTestAccount(database, "bea");
  await addAccountRole(database, {
    actorAccountId: owner,
    applicationId: shopId,
    roleIdentifier: "shop-index",
    accountId: bea.accountId,
  });
  const cases: [Access, number][] = [
    [await accessOf(owner, { authenticatedAt: new Date(0) }), 1_000],
    [await accessOf(owner, { authenticatedAt: new Date(0) }), 3_600_000],
    [await accessOf(bea.accountId), 1_000],
  ];
  await addAccountRole(database, {
    actorAccountId: owner,
    applicationId: shopId,
    roleIdentifier: "careful",
    accountId: bea.accountId,
  });
  cases.push([await accessOf(bea.accountId), 1_000]);
  const order = await database
    .selectFrom("action")
    .select("id")
    .where("identifier", "=", "order")
    .executeTakeFirstOrThrow();
  cases.push([await accessOf(bea.accountId, { authorizations: [{ actionId: order.id, way: "read" }] }), 1_000]);
  cases.push([await accessOf(bea.accountId, { application: "blog" }), 1_000]);
  for (const [access, now] of cases) {
    const together = await listWayAnswers(database, { access, applicationIdentifier: "shop", now });
    expect(together).toEqual(await oneByOne(access, "shop", now));
  }
  const careful = await listWayAnswers(database, { access: cases[3]![0], applicationIdentifier: "shop" });
  expect(careful).toEqual([
    { actionIdentifier: "basket", way: "create", allowed: true },
    { actionIdentifier: "basket", way: "write", allowed: false, reason: "prohibition" },
    { actionIdentifier: "order", way: "read", allowed: true },
    { actionIdentifier: "order", way: "delete", allowed: false, reason: "authentication" },
    { actionIdentifier: "secret", way: "read", allowed: false, reason: "authorization" },
  ]);
});

test("a Punishment's Role counts while it is issued", async () => {
  const { database } = context.server;
  const bea = await createTestAccount(database, "bea");
  await addAccountRole(database, {
    actorAccountId: owner,
    applicationId: shopId,
    roleIdentifier: "shop-index",
    accountId: bea.accountId,
  });
  const rule = await createTestRule(database, { applicationId: shopId, identifier: "spam", punishment: "careful" });
  await issueTestPunishment(database, { rule, contactIds: [bea.contactId], endsAt: new Date(10_000) });
  const access = await accessOf(bea.accountId);
  for (const now of [5_000, 20_000])
    expect(await listWayAnswers(database, { access, applicationIdentifier: "shop", now })).toEqual(
      await oneByOne(access, "shop", now),
    );
  expect(
    (await listWayAnswers(database, { access, applicationIdentifier: "shop", now: 5_000 })).find(
      ({ actionIdentifier, way }) => actionIdentifier === "basket" && way === "write",
    ),
  ).toEqual({ actionIdentifier: "basket", way: "write", allowed: false, reason: "prohibition" });
});

test("an Application that isn't there has no ways", async () => {
  const access = await accessOf(owner);
  expect(await listWayAnswers(context.server.database, { access, applicationIdentifier: "nowhere" })).toEqual([]);
});

test("a closed Application answers closed to an account its entry Role doesn't hold, as may does", async () => {
  const { database } = context.server;
  const bea = await createTestAccount(database, "bea");
  const actor = { actorAccountId: owner, applicationId: shopId };
  await addAccountRole(database, { ...actor, roleIdentifier: "shop-index", accountId: bea.accountId });
  const entry = await createRole(database, { ...actor, identifier: "shop-entry" });
  if (!entry.created) throw new Error(entry.reason);
  await database.insertInto("role_entry").values({ role_id: entry.roleId, application_id: shopId }).execute();
  await database.insertInto("application_closed").values({ application_id: shopId }).execute();
  await addAccountRole(database, { ...actor, roleIdentifier: "shop-entry", accountId: owner });
  const access = await accessOf(bea.accountId);
  const answers = await listWayAnswers(database, { access, applicationIdentifier: "shop", now: 1_000 });
  expect(answers).toEqual(await oneByOne(access, "shop", 1_000));
  expect(new Set(answers.map((answer) => (answer.allowed ? "allowed" : answer.reason)))).toEqual(new Set(["closed"]));
  const own = await accessOf(owner);
  expect(await listWayAnswers(database, { access: own, applicationIdentifier: "shop", now: 1_000 })).toEqual(
    await oneByOne(own, "shop", 1_000),
  );
  expect(
    (await listWayAnswers(database, { access: own, applicationIdentifier: "shop" })).some((answer) => answer.allowed),
  ).toBe(true);
  // Another Application's Access is refused as before.
  const blog = await accessOf(bea.accountId, { application: "blog" });
  expect(await listWayAnswers(database, { access: blog, applicationIdentifier: "shop", now: 1_000 })).toEqual(
    await oneByOne(blog, "shop", 1_000),
  );
});
