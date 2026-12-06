import { afterEach, beforeEach, expect, test } from "vitest";
import { defineAction } from "@sharadox/account-web-library/action";
import { createApplication } from "@sharadox/account-web-library/application";
import {
  addAuthorizationGroupMember,
  createAuthorizationGroup,
  deleteAuthorizationGroup,
  grantAuthorizationGroupAction,
  listAccountAuthorizationGroups,
  listApplicationAuthorizationGroups,
  removeAuthorizationGroupMember,
  revokeAuthorizationGroupAction,
} from "@sharadox/account-web-library/authorization-group";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let member: string;
let applicationId: string;
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "ana")).accountId;
  member = (await createTestAccount(context.server.database, "bea")).accountId;
  const created = await createApplication(context.server.database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
  await defineAction(context.server.database, { actorAccountId: owner, applicationId, identifier: "order" });
  await defineAction(context.server.database, { actorAccountId: owner, applicationId, identifier: "refund" });
});
afterEach(() => context.close());

test("groups grant Actions to their members; menus list an account's groups without the Index one", async () => {
  const { database } = context.server;
  const created = await createAuthorizationGroup(database, {
    actorAccountId: owner,
    applicationId,
    identifier: "staff",
  });
  expect(created).toEqual({ created: true, authorizationGroupId: expect.any(String) });
  const actor = { actorAccountId: owner, applicationId };
  expect(
    await grantAuthorizationGroupAction(database, { ...actor, groupIdentifier: "staff", actionIdentifier: "refund" }),
  ).toEqual({
    granted: true,
  });
  await grantAuthorizationGroupAction(database, { ...actor, groupIdentifier: "staff", actionIdentifier: "refund" });
  await grantAuthorizationGroupAction(database, { ...actor, groupIdentifier: "index", actionIdentifier: "order" });
  expect(
    await addAuthorizationGroupMember(database, { ...actor, groupIdentifier: "staff", accountId: member }),
  ).toEqual({
    added: true,
  });
  await addAuthorizationGroupMember(database, { ...actor, groupIdentifier: "staff", accountId: member });
  await addAuthorizationGroupMember(database, { ...actor, groupIdentifier: "index", accountId: member });
  expect(await listAccountAuthorizationGroups(database, { accountId: member })).toEqual([
    { applicationIdentifier: "shop", groupIdentifier: "staff" },
  ]);
  expect(await listAccountAuthorizationGroups(database, { accountId: member, includeIndex: true })).toEqual([
    { applicationIdentifier: "shop", groupIdentifier: "index" },
    { applicationIdentifier: "shop", groupIdentifier: "staff" },
  ]);
  expect(await listApplicationAuthorizationGroups(database, { applicationId })).toEqual([
    { id: expect.any(String), identifier: "index", actionIdentifiers: ["order"], memberCount: 2 },
    { id: expect.any(String), identifier: "staff", actionIdentifiers: ["refund"], memberCount: 1 },
  ]);
  expect(
    await revokeAuthorizationGroupAction(database, { ...actor, groupIdentifier: "staff", actionIdentifier: "refund" }),
  ).toEqual({
    revoked: true,
  });
  expect(
    await removeAuthorizationGroupMember(database, { ...actor, groupIdentifier: "staff", accountId: member }),
  ).toEqual({
    removed: true,
  });
  expect((await listApplicationAuthorizationGroups(database, { applicationId }))[1]).toMatchObject({
    actionIdentifiers: [],
    memberCount: 0,
  });
  expect(await deleteAuthorizationGroup(database, { ...actor, identifier: "staff" })).toEqual({ deleted: true });
  expect(await deleteAuthorizationGroup(database, { ...actor, identifier: "staff" })).toEqual({
    deleted: false,
    reason: "none",
  });
});

test("the Index group can't be made or deleted by hand; identifiers are checked; unknown groups and actions refused", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId };
  expect(await createAuthorizationGroup(database, { ...actor, identifier: "index" })).toEqual({
    created: false,
    reason: "index",
  });
  expect(await deleteAuthorizationGroup(database, { ...actor, identifier: "index" })).toEqual({
    deleted: false,
    reason: "index",
  });
  expect(await createAuthorizationGroup(database, { ...actor, identifier: "" })).toEqual({
    created: false,
    reason: "defined-identifier-invalid",
  });
  await createAuthorizationGroup(database, { ...actor, identifier: "Staff" });
  expect(await createAuthorizationGroup(database, { ...actor, identifier: "staff" })).toEqual({
    created: false,
    reason: "defined-identifier-taken",
  });
  expect(
    await grantAuthorizationGroupAction(database, { ...actor, groupIdentifier: "none", actionIdentifier: "order" }),
  ).toEqual({
    granted: false,
    reason: "none",
  });
  expect(
    await grantAuthorizationGroupAction(database, { ...actor, groupIdentifier: "staff", actionIdentifier: "none" }),
  ).toEqual({
    granted: false,
    reason: "none",
  });
  expect(
    await revokeAuthorizationGroupAction(database, { ...actor, groupIdentifier: "staff", actionIdentifier: "none" }),
  ).toEqual({
    revoked: false,
    reason: "none",
  });
  expect(await addAuthorizationGroupMember(database, { ...actor, groupIdentifier: "none", accountId: member })).toEqual(
    {
      added: false,
      reason: "none",
    },
  );
  expect(
    await removeAuthorizationGroupMember(database, { ...actor, groupIdentifier: "none", accountId: member }),
  ).toEqual({
    removed: false,
    reason: "none",
  });
});

test("only the owner administers groups", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: member, applicationId };
  expect(await createAuthorizationGroup(database, { ...actor, identifier: "staff" })).toEqual({
    created: false,
    reason: "owner",
  });
  expect(await deleteAuthorizationGroup(database, { ...actor, identifier: "staff" })).toEqual({
    deleted: false,
    reason: "owner",
  });
  expect(
    await grantAuthorizationGroupAction(database, { ...actor, groupIdentifier: "index", actionIdentifier: "order" }),
  ).toEqual({
    granted: false,
    reason: "owner",
  });
  expect(
    await revokeAuthorizationGroupAction(database, { ...actor, groupIdentifier: "index", actionIdentifier: "order" }),
  ).toEqual({
    revoked: false,
    reason: "owner",
  });
  expect(
    await addAuthorizationGroupMember(database, { ...actor, groupIdentifier: "index", accountId: member }),
  ).toEqual({
    added: false,
    reason: "owner",
  });
  expect(
    await removeAuthorizationGroupMember(database, { ...actor, groupIdentifier: "index", accountId: owner }),
  ).toEqual({
    removed: false,
    reason: "owner",
  });
});
