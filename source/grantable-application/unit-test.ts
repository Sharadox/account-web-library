import { afterEach, beforeEach, expect, test } from "vitest";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { may } from "@sharadox/account-web-library/authorization-check";
import { defineAction } from "@sharadox/account-web-library/action";
import { addAccountRole } from "@sharadox/account-web-library/role";
import { setUpSubApplication } from "@sharadox/account-web-library/sub-application-set-up";
import type { SubApplicationSetUp } from "@sharadox/account-web-library/sub-application-set-up/type";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import {
  findGrantableApplication,
  findGrantableApplicationId,
  listGrantableActions,
} from "@sharadox/account-web-library/grantable-application";

let context: TestServer;
let owner: { accountId: string; contactId: string };
let parentId: string;
beforeEach(async () => {
  context = await createTestServer();
  owner = await createTestAccount(context.server.database, "owner");
  await setUpAccountApplication(context.server, { ownerAccountId: owner.accountId });
  parentId = await createTestApplication(context.server.database, owner.accountId);
});
afterEach(() => context.close());

const free = { requiresAuthentication: false } as const;
const CALENDAR: SubApplicationSetUp = {
  identifier: "calendar-application",
  parentIdentifier: "example",
  rolePrefix: "calendar",
  actions: [
    { identifier: "calendar", ways: { create: free, read: free, write: free, delete: free } },
    { identifier: "account-key", ways: { create: free, read: free } },
  ],
  roles: [{ identifier: "calendar-index", actions: { calendar: ["create", "read", "write", "delete"] } }],
};

test("the grantable Actions: the Application's own, then every sub-Application's, each way once", async () => {
  const { database } = context.server;
  const before = await listGrantableActions(database, { applicationId: parentId });
  expect(before.every(({ applicationIdentifier }) => applicationIdentifier === "example")).toBe(true);
  expect(before).toContainEqual({ applicationIdentifier: "example", actionIdentifier: "account", way: "read" });
  await setUpSubApplication(context.server, CALENDAR);
  // Another owner's Application, no sub-Application of this one: never listed.
  const stranger = await createTestAccount(database, "stranger");
  const foreignId = await createTestApplication(database, stranger.accountId, "foreign");
  await defineAction(database, {
    actorAccountId: stranger.accountId,
    applicationId: foreignId,
    identifier: "secret",
    ways: { read: free },
  });
  const after = await listGrantableActions(database, { applicationId: parentId });
  expect(after.slice(0, before.length)).toEqual(before);
  expect(after.slice(before.length)).toEqual([
    { applicationIdentifier: "calendar-application", actionIdentifier: "account-key", way: "create" },
    { applicationIdentifier: "calendar-application", actionIdentifier: "account-key", way: "read" },
    { applicationIdentifier: "calendar-application", actionIdentifier: "calendar", way: "create" },
    { applicationIdentifier: "calendar-application", actionIdentifier: "calendar", way: "read" },
    { applicationIdentifier: "calendar-application", actionIdentifier: "calendar", way: "write" },
    { applicationIdentifier: "calendar-application", actionIdentifier: "calendar", way: "delete" },
  ]);
  // An Application that doesn't exist grants nothing.
  expect(await listGrantableActions(database, { applicationId: "00000000-0000-7000-8000-000000000000" })).toEqual([]);
});

test("an Access may be made for the Application or a sub-Application of it, never a foreign one", async () => {
  const { database } = context.server;
  // Every account there at set-up is given the sub-Application's Index Role.
  const ana = await createTestAccount(database, "ana");
  const { applicationId: calendarId } = await setUpSubApplication(context.server, CALENDAR);
  const stranger = await createTestAccount(database, "stranger");
  await createTestApplication(database, stranger.accountId, "foreign");
  expect(
    await findGrantableApplicationId(database, { applicationId: parentId, applicationIdentifier: "EXAMPLE" }),
  ).toBe(parentId);
  expect(
    await findGrantableApplicationId(database, {
      applicationId: parentId,
      applicationIdentifier: "Calendar-Application",
    }),
  ).toBe(calendarId);
  expect(
    await findGrantableApplicationId(database, { applicationId: parentId, applicationIdentifier: "foreign" }),
  ).toBeUndefined();
  expect(
    await findGrantableApplicationId(database, { applicationId: parentId, applicationIdentifier: "nowhere" }),
  ).toBeUndefined();
  // From a sub-Application, its parent is no sub-Application of it.
  expect(
    await findGrantableApplicationId(database, { applicationId: calendarId, applicationIdentifier: "example" }),
  ).toBeUndefined();

  // An artificial-intelligence Access made for the sub-Application does its Actions there.
  const { token } = await createAccess(database, {
    type: "artificial-intelligence",
    accountId: ana.accountId,
    applicationId: calendarId,
  });
  const access = (await readAccess(database, { token, applicationIdentifier: "calendar-application" }))!;
  expect(
    await may(database, {
      access,
      applicationIdentifier: "calendar-application",
      actionIdentifier: "calendar",
      way: "read",
    }),
  ).toEqual({ allowed: true });
});

test("Create Access for a closed Application: refused (closed) for an account it doesn't let in, so no key exists for one", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const { applicationId: calendarId } = await setUpSubApplication(context.server, { ...CALENDAR, closed: true });
  const find = (accountId: string, applicationIdentifier: string) =>
    findGrantableApplication(database, { applicationId: parentId, applicationIdentifier, accountId });
  expect(await find(owner.accountId, "Calendar-Application")).toEqual({ found: true, applicationId: calendarId });
  expect(await find(ana.accountId, "calendar-application")).toEqual({ found: false, reason: "closed" });
  // The site's own Application is never closed; one not listed stays `application`.
  expect(await find(ana.accountId, "example")).toEqual({ found: true, applicationId: parentId });
  expect(await find(ana.accountId, "nowhere")).toEqual({ found: false, reason: "application" });
  // Let in by the owner: allowed.
  await addAccountRole(database, {
    actorAccountId: owner.accountId,
    applicationId: calendarId,
    roleIdentifier: "calendar-entry",
    accountId: ana.accountId,
  });
  expect(await find(ana.accountId, "calendar-application")).toEqual({ found: true, applicationId: calendarId });
});
