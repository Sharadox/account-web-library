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
  const created = await createApplication(context.server.database, { ownerAccountId: owner, key: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
  await defineAction(context.server.database, { actorAccountId: owner, applicationId, key: "order" });
  await defineAction(context.server.database, { actorAccountId: owner, applicationId, key: "refund" });
});
afterEach(() => context.close());

test("groups grant Actions to their members; menus list an account's groups without the Index one", async () => {
  const { database } = context.server;
  const created = await createAuthorizationGroup(database, { actorAccountId: owner, applicationId, key: "staff" });
  expect(created).toEqual({ created: true, authorizationGroupId: expect.any(String) });
  const actor = { actorAccountId: owner, applicationId };
  expect(await grantAuthorizationGroupAction(database, { ...actor, groupKey: "staff", actionKey: "refund" })).toEqual({
    granted: true,
  });
  await grantAuthorizationGroupAction(database, { ...actor, groupKey: "staff", actionKey: "refund" });
  await grantAuthorizationGroupAction(database, { ...actor, groupKey: "index", actionKey: "order" });
  expect(await addAuthorizationGroupMember(database, { ...actor, groupKey: "staff", accountId: member })).toEqual({
    added: true,
  });
  await addAuthorizationGroupMember(database, { ...actor, groupKey: "staff", accountId: member });
  await addAuthorizationGroupMember(database, { ...actor, groupKey: "index", accountId: member });
  expect(await listAccountAuthorizationGroups(database, { accountId: member })).toEqual([
    { applicationKey: "shop", groupKey: "staff" },
  ]);
  expect(await listAccountAuthorizationGroups(database, { accountId: member, includeIndex: true })).toEqual([
    { applicationKey: "shop", groupKey: "index" },
    { applicationKey: "shop", groupKey: "staff" },
  ]);
  expect(await listApplicationAuthorizationGroups(database, { applicationId })).toEqual([
    { id: expect.any(String), key: "index", actionKeys: ["order"], memberCount: 2 },
    { id: expect.any(String), key: "staff", actionKeys: ["refund"], memberCount: 1 },
  ]);
  expect(await revokeAuthorizationGroupAction(database, { ...actor, groupKey: "staff", actionKey: "refund" })).toEqual({
    revoked: true,
  });
  expect(await removeAuthorizationGroupMember(database, { ...actor, groupKey: "staff", accountId: member })).toEqual({
    removed: true,
  });
  expect((await listApplicationAuthorizationGroups(database, { applicationId }))[1]).toMatchObject({
    actionKeys: [],
    memberCount: 0,
  });
  expect(await deleteAuthorizationGroup(database, { ...actor, key: "staff" })).toEqual({ deleted: true });
  expect(await deleteAuthorizationGroup(database, { ...actor, key: "staff" })).toEqual({
    deleted: false,
    reason: "none",
  });
});

test("the Index group can't be made or deleted by hand; keys are checked; unknown groups and actions refused", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId };
  expect(await createAuthorizationGroup(database, { ...actor, key: "index" })).toEqual({
    created: false,
    reason: "index",
  });
  expect(await deleteAuthorizationGroup(database, { ...actor, key: "index" })).toEqual({
    deleted: false,
    reason: "index",
  });
  expect(await createAuthorizationGroup(database, { ...actor, key: "Staff" })).toEqual({
    created: false,
    reason: "key-invalid",
  });
  await createAuthorizationGroup(database, { ...actor, key: "staff" });
  expect(await createAuthorizationGroup(database, { ...actor, key: "staff" })).toEqual({
    created: false,
    reason: "key-taken",
  });
  expect(await grantAuthorizationGroupAction(database, { ...actor, groupKey: "none", actionKey: "order" })).toEqual({
    granted: false,
    reason: "none",
  });
  expect(await grantAuthorizationGroupAction(database, { ...actor, groupKey: "staff", actionKey: "none" })).toEqual({
    granted: false,
    reason: "none",
  });
  expect(await revokeAuthorizationGroupAction(database, { ...actor, groupKey: "staff", actionKey: "none" })).toEqual({
    revoked: false,
    reason: "none",
  });
  expect(await addAuthorizationGroupMember(database, { ...actor, groupKey: "none", accountId: member })).toEqual({
    added: false,
    reason: "none",
  });
  expect(await removeAuthorizationGroupMember(database, { ...actor, groupKey: "none", accountId: member })).toEqual({
    removed: false,
    reason: "none",
  });
});

test("only the owner administers groups", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: member, applicationId };
  expect(await createAuthorizationGroup(database, { ...actor, key: "staff" })).toEqual({
    created: false,
    reason: "owner",
  });
  expect(await deleteAuthorizationGroup(database, { ...actor, key: "staff" })).toEqual({
    deleted: false,
    reason: "owner",
  });
  expect(await grantAuthorizationGroupAction(database, { ...actor, groupKey: "index", actionKey: "order" })).toEqual({
    granted: false,
    reason: "owner",
  });
  expect(await revokeAuthorizationGroupAction(database, { ...actor, groupKey: "index", actionKey: "order" })).toEqual({
    revoked: false,
    reason: "owner",
  });
  expect(await addAuthorizationGroupMember(database, { ...actor, groupKey: "index", accountId: member })).toEqual({
    added: false,
    reason: "owner",
  });
  expect(await removeAuthorizationGroupMember(database, { ...actor, groupKey: "index", accountId: owner })).toEqual({
    removed: false,
    reason: "owner",
  });
});
