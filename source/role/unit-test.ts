import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import { defineAction } from "@sharadox/account-web-library/action";
import { createApplication } from "@sharadox/account-web-library/application";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import {
  addAccountRole,
  createRole,
  deleteRole,
  deleteRoleAction,
  findActionWayId,
  findIndexRole,
  findOrCreateIndexRole,
  findOrCreateRole,
  listAccountRoles,
  listApplicationRoles,
  listRoleMembers,
  removeAccountRole,
  setRoleAction,
} from "@sharadox/account-web-library/role";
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
  const ways = { read: { requiresAuthentication: false }, delete: { requiresAuthentication: true } };
  await defineAction(context.server.database, { actorAccountId: owner, applicationId, identifier: "order", ways });
  await defineAction(context.server.database, { actorAccountId: owner, applicationId, identifier: "refund", ways });
});
afterEach(() => context.close());

test("Roles permit or prohibit ways of Actions; accounts are given them by hand; menus leave the Index Role out", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId };
  expect(await createRole(database, { ...actor, identifier: "staff" })).toEqual({
    created: true,
    roleId: expect.any(String),
  });
  const link = { ...actor, roleIdentifier: "staff", actionIdentifier: "refund" };
  expect(await setRoleAction(database, { ...link, way: "delete", effect: "permission" })).toEqual({ set: true });
  await setRoleAction(database, { ...link, way: "delete", effect: "permission" });
  await setRoleAction(database, { ...link, way: "read", effect: "permission" });
  // Setting again changes the effect.
  await setRoleAction(database, { ...link, way: "read", effect: "prohibition" });
  await setRoleAction(database, {
    ...actor,
    roleIdentifier: "shop-index",
    actionIdentifier: "order",
    way: "read",
    effect: "permission",
  });
  expect(await addAccountRole(database, { ...actor, roleIdentifier: "staff", accountId: member })).toEqual({
    added: true,
  });
  await addAccountRole(database, { ...actor, roleIdentifier: "STAFF", accountId: member });
  await addAccountRole(database, { ...actor, roleIdentifier: "shop-index", accountId: member });
  expect((await listAccountRoles(database, { accountId: member })).items).toEqual([
    { applicationIdentifier: "shop", roleIdentifier: "staff" },
  ]);
  expect((await listAccountRoles(database, { accountId: member, includeIndex: true })).items).toEqual([
    { applicationIdentifier: "shop", roleIdentifier: "shop-index" },
    { applicationIdentifier: "shop", roleIdentifier: "staff" },
  ]);
  expect((await listApplicationRoles(database, { applicationId })).items).toEqual([
    {
      id: expect.any(String),
      identifier: "shop-index",
      index: true,
      actions: [{ actionIdentifier: "order", way: "read", effect: "permission" }],
      memberCount: 2,
    },
    {
      id: expect.any(String),
      identifier: "staff",
      index: false,
      actions: [
        { actionIdentifier: "refund", way: "read", effect: "prohibition" },
        { actionIdentifier: "refund", way: "delete", effect: "permission" },
      ],
      memberCount: 1,
    },
  ]);
  expect(await readPagesOfOne((page) => listApplicationRoles(database, { applicationId, ...page }))).toEqual(
    (await listApplicationRoles(database, { applicationId })).items,
  );
  expect(
    await readPagesOfOne((page) => listAccountRoles(database, { accountId: member, includeIndex: true, ...page })),
  ).toEqual([
    { applicationIdentifier: "shop", roleIdentifier: "shop-index" },
    { applicationIdentifier: "shop", roleIdentifier: "staff" },
  ]);
  expect(await deleteRoleAction(database, { ...link, way: "delete" })).toEqual({ deleted: true });
  expect(await deleteRoleAction(database, { ...link, way: "delete" })).toEqual({ deleted: false, reason: "none" });
  expect(await removeAccountRole(database, { ...actor, roleIdentifier: "staff", accountId: member })).toEqual({
    removed: true,
  });
  expect((await listApplicationRoles(database, { applicationId })).items[1]).toMatchObject({
    actions: [{ actionIdentifier: "refund", way: "read", effect: "prohibition" }],
    memberCount: 0,
  });
  expect(await deleteRole(database, { ...actor, identifier: "staff" })).toEqual({ deleted: true });
  expect(await deleteRole(database, { ...actor, identifier: "staff" })).toEqual({ deleted: false, reason: "none" });
});

test("a Role's members, a page at a time in the order they were given it, for the Application's owner only", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId };
  const cara = (await createTestAccount(database, "cara")).accountId;
  await createRole(database, { ...actor, identifier: "staff" });
  await addAccountRole(database, { ...actor, roleIdentifier: "staff", accountId: cara });
  await addAccountRole(database, { ...actor, roleIdentifier: "staff", accountId: member });
  const whole = await listRoleMembers(database, { keyring, ...actor, roleIdentifier: "STAFF" });
  expect(whole).toEqual({
    items: [
      { accountId: cara, name: "cara", identifier: "cara" },
      { accountId: member, name: "bea", identifier: "bea" },
    ],
    nextCursor: null,
  });
  expect(
    await readPagesOfOne(
      async (page) => (await listRoleMembers(database, { keyring, ...actor, roleIdentifier: "staff", ...page }))!,
    ),
  ).toEqual(whole!.items);
  expect(await listRoleMembers(database, { keyring, ...actor, roleIdentifier: "none" })).toEqual({
    items: [],
    nextCursor: null,
  });
  expect(
    await listRoleMembers(database, { keyring, actorAccountId: member, applicationId, roleIdentifier: "staff" }),
  ).toBeUndefined();
});

test("the Index Role can't be made or deleted by hand; identifiers are checked; unknown Roles and ways refused", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId };
  expect(await createRole(database, { ...actor, identifier: "Index" })).toEqual({ created: false, reason: "index" });
  expect(await deleteRole(database, { ...actor, identifier: "shop-index" })).toEqual({
    deleted: false,
    reason: "index",
  });
  expect(await createRole(database, { ...actor, identifier: "" })).toEqual({
    created: false,
    reason: "defined-identifier-invalid",
  });
  await createRole(database, { ...actor, identifier: "Staff" });
  expect(await createRole(database, { ...actor, identifier: "staff" })).toEqual({
    created: false,
    reason: "defined-identifier-taken",
  });
  for (const [roleIdentifier, actionIdentifier, way] of [
    ["none", "order", "read"],
    ["staff", "none", "read"],
    ["staff", "order", "write"],
  ] as const) {
    expect(
      await setRoleAction(database, { ...actor, roleIdentifier, actionIdentifier, way, effect: "permission" }),
    ).toEqual({ set: false, reason: "none" });
    expect(await deleteRoleAction(database, { ...actor, roleIdentifier, actionIdentifier, way })).toEqual({
      deleted: false,
      reason: "none",
    });
  }
  expect(await addAccountRole(database, { ...actor, roleIdentifier: "none", accountId: member })).toEqual({
    added: false,
    reason: "none",
  });
  expect(await removeAccountRole(database, { ...actor, roleIdentifier: "none", accountId: member })).toEqual({
    removed: false,
    reason: "none",
  });
});

test("only the owner administers Roles", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: member, applicationId };
  const link = { ...actor, roleIdentifier: "shop-index", actionIdentifier: "order", way: "read" as const };
  expect(await createRole(database, { ...actor, identifier: "staff" })).toEqual({ created: false, reason: "owner" });
  expect(await deleteRole(database, { ...actor, identifier: "staff" })).toEqual({ deleted: false, reason: "owner" });
  expect(await setRoleAction(database, { ...link, effect: "permission" })).toEqual({ set: false, reason: "owner" });
  expect(await deleteRoleAction(database, link)).toEqual({ deleted: false, reason: "owner" });
  expect(await addAccountRole(database, { ...actor, roleIdentifier: "shop-index", accountId: member })).toEqual({
    added: false,
    reason: "owner",
  });
  expect(await removeAccountRole(database, { ...actor, roleIdentifier: "shop-index", accountId: owner })).toEqual({
    removed: false,
    reason: "owner",
  });
});

test("the database keeps a link a Permission or a Prohibition, exactly one, and within one Application", async () => {
  const { database } = context.server;
  const blog = await createApplication(database, { ownerAccountId: owner, identifier: "blog" });
  if (!blog.created) throw new Error(blog.reason);
  const role = await database
    .selectFrom("role")
    .select("id")
    .where("application_id", "=", blog.applicationId)
    .executeTakeFirstOrThrow();
  const actionWayId = (await findActionWayId(database, { applicationId, actionIdentifier: "order", way: "read" }))!;
  await expect(
    database.insertInto("role_action_read").values({ role_id: role.id, action_read_id: actionWayId }).execute(),
  ).rejects.toThrow(/its own application/);
  const index = await database
    .selectFrom("role")
    .select("id")
    .where("application_id", "=", applicationId)
    .executeTakeFirstOrThrow();
  // Neither type: refused at commit.
  await expect(
    database.insertInto("role_action_read").values({ role_id: index.id, action_read_id: actionWayId }).execute(),
  ).rejects.toThrow(/either a permission or a prohibition/);
  // Both types: refused at commit.
  await expect(
    inTransaction(database, async (transaction) => {
      const link = await transaction
        .insertInto("role_action_read")
        .values({ role_id: index.id, action_read_id: actionWayId })
        .returning("id")
        .executeTakeFirstOrThrow();
      await transaction.insertInto("role_action_read_permission").values({ role_action_read_id: link.id }).execute();
      await transaction.insertInto("role_action_read_prohibition").values({ role_action_read_id: link.id }).execute();
    }),
  ).rejects.toThrow(/either a permission or a prohibition/);
  // Taking the type away alone: refused; the link going with it is fine.
  await setRoleAction(database, {
    actorAccountId: owner,
    applicationId,
    roleIdentifier: "shop-index",
    actionIdentifier: "order",
    way: "read",
    effect: "prohibition",
  });
  await expect(database.deleteFrom("role_action_read_prohibition").execute()).rejects.toThrow(
    /either a permission or a prohibition/,
  );
  await database.deleteFrom("role_action_read").execute();
  expect(await database.selectFrom("role_action_read_prohibition").selectAll().execute()).toEqual([]);
});

test("a Role's identifier is unique across every Application; an Index Role is told by its type", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId };
  const blog = await createApplication(database, { ownerAccountId: owner, identifier: "blog" });
  if (!blog.created) throw new Error(blog.reason);
  const blogActor = { actorAccountId: owner, applicationId: blog.applicationId };
  expect(await createRole(database, { ...actor, identifier: "manager" })).toMatchObject({ created: true });
  expect(await createRole(database, { ...blogActor, identifier: "Manager" })).toEqual({
    created: false,
    reason: "defined-identifier-taken",
  });
  // Code setting an Application up gets the same answer, thrown.
  await expect(
    findOrCreateRole(database, { applicationId: blog.applicationId, identifier: "MANAGER" }),
  ).rejects.toThrow('the Role identifier "MANAGER" is another Application\'s');
  // An Index Role is found by its type, and renamed when set up under another identifier.
  const index = await findIndexRole(database, blog.applicationId);
  expect(index).toEqual(expect.any(String));
  expect(await findOrCreateIndexRole(database, { applicationId: blog.applicationId, identifier: "blog-home" })).toBe(
    index,
  );
  expect(await findOrCreateIndexRole(database, { applicationId: blog.applicationId, identifier: "blog-home" })).toBe(
    index,
  );
  expect(
    (await listApplicationRoles(database, { applicationId: blog.applicationId })).items.map(({ identifier, index }) => [
      identifier,
      index,
    ]),
  ).toEqual([["blog-home", true]]);
  await expect(
    findOrCreateIndexRole(database, { applicationId: blog.applicationId, identifier: "manager" }),
  ).rejects.toThrow('the Role identifier "manager" is another Role\'s');
  // One made where the Application has none.
  await database.deleteFrom("role").where("id", "=", index!).execute();
  expect(await findIndexRole(database, blog.applicationId)).toBeUndefined();
  const made = await findOrCreateIndexRole(database, { applicationId: blog.applicationId, identifier: "blog-index" });
  expect(await findIndexRole(database, blog.applicationId)).toBe(made);
  // A Role named like an Index Role is no Index Role; the Index Role can't be deleted by hand, whatever its name.
  expect(await createRole(database, { ...blogActor, identifier: "home" })).toMatchObject({ created: true });
  expect(await deleteRole(database, { ...blogActor, identifier: "home" })).toEqual({ deleted: true });
  expect(await deleteRole(database, { ...blogActor, identifier: "blog-index" })).toEqual({
    deleted: false,
    reason: "index",
  });
  expect(await deleteRole(database, { ...blogActor, identifier: "nothing" })).toEqual({
    deleted: false,
    reason: "none",
  });
});

test("an Application's entry Role can't be deleted by hand: closed, it would shut its owner out", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId };
  const entry = await createRole(database, { ...actor, identifier: "shop-entry" });
  if (!entry.created) throw new Error(entry.reason);
  await database.insertInto("role_entry").values({ role_id: entry.roleId, application_id: applicationId }).execute();
  expect(await deleteRole(database, { ...actor, identifier: "shop-entry" })).toEqual({
    deleted: false,
    reason: "entry",
  });
  expect(await database.selectFrom("role").select("id").where("id", "=", entry.roleId).execute()).toHaveLength(1);
});
