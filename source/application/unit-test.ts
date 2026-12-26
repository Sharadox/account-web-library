import { insertFile } from "@sharadox/account-web-library/file-record";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  createApplication,
  deleteApplication,
  indexRoleIdentifier,
  listOwnedApplications,
} from "@sharadox/account-web-library/application";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestFile } from "@sharadox/account-web-library/test-file";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("creates an Application with its Index Role, given to the owner", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const result = await createApplication(database, { ownerAccountId: ana.accountId, identifier: "shop", now: 1_000 });
  if (!result.created) throw new Error(result.reason);
  const roles = await database
    .selectFrom("role")
    .innerJoin("account_role", "account_role.role_id", "role.id")
    .select(["role.identifier", "role.application_id", "account_role.account_id"])
    .execute();
  expect(roles).toEqual([
    { identifier: "shop-index", application_id: result.applicationId, account_id: ana.accountId },
  ]);
  expect((await listOwnedApplications(database, { accountId: ana.accountId })).items).toEqual([
    { id: result.applicationId, identifier: "shop", createdAt: new Date(1_000) },
  ]);
  expect((await createApplication(database, { ownerAccountId: ana.accountId, identifier: "blog" })).created).toBe(true);
  expect(
    (await listOwnedApplications(database, { accountId: ana.accountId })).items.map(({ identifier }) => identifier),
  ).toEqual(["blog", "shop"]);
  expect(
    (await readPagesOfOne((page) => listOwnedApplications(database, { accountId: ana.accountId, ...page }))).map(
      ({ identifier }) => identifier,
    ),
  ).toEqual(["blog", "shop"]);
});

test("refuses an invalid or taken identifier", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  expect(await createApplication(database, { ownerAccountId: ana.accountId, identifier: "Shop\n" })).toEqual({
    created: false,
    reason: "defined-identifier-invalid",
  });
  await createApplication(database, { ownerAccountId: ana.accountId, identifier: "Shop" });
  expect(await createApplication(database, { ownerAccountId: ana.accountId, identifier: "SHOP" })).toEqual({
    created: false,
    reason: "defined-identifier-taken",
  });
});

test("only the owner deletes it, its file objects first, then the files' rows and the application", async () => {
  const { database, fileStorage } = context.server;
  const ana = await createTestAccount(database, "ana");
  const bea = await createTestAccount(database, "bea");
  const created = await createApplication(database, { ownerAccountId: ana.accountId, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  const { fileId, key: identifier } = await insertFile(database, {
    applicationId: created.applicationId,
    branch: "x.development",
    area: "account",
    thing: "avatar",
    contentType: "image/png",
    byteSize: 3,
  });
  const file = { id: fileId };
  await database.insertInto("account_avatar").values({ account_id: bea.accountId, file_id: file.id }).execute();
  await fileStorage.put(identifier, new Uint8Array([1, 2, 3]), "image/png");
  expect(
    await deleteApplication(context.server, { actorAccountId: bea.accountId, applicationId: created.applicationId }),
  ).toEqual({
    deleted: false,
    reason: "owner",
  });
  expect(
    await deleteApplication(context.server, { actorAccountId: ana.accountId, applicationId: created.applicationId }),
  ).toEqual({
    deleted: true,
  });
  expect(fileStorage.objects.has(identifier)).toBe(false);
  expect(await database.selectFrom("application").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("file").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("account_avatar").select("id").execute()).toEqual([]);
});

test("an application without files is deleted too", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const created = await createApplication(database, { ownerAccountId: ana.accountId, identifier: "empty" });
  if (!created.created) throw new Error(created.reason);
  expect(
    await deleteApplication(context.server, { actorAccountId: ana.accountId, applicationId: created.applicationId }),
  ).toEqual({
    deleted: true,
  });
});

test("stops when an object is still there after deleting it, keeping the Application and its rows", async () => {
  const { database, fileStorage } = context.server;
  const ana = await createTestAccount(database, "ana");
  const created = await createApplication(database, { ownerAccountId: ana.accountId, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  await createTestFile(context.server, { applicationId: created.applicationId, accountId: ana.accountId });
  fileStorage.remove = async () => undefined;
  expect(
    await deleteApplication(context.server, { actorAccountId: ana.accountId, applicationId: created.applicationId }),
  ).toEqual({ deleted: false, reason: "file-storage" });
  expect(await database.selectFrom("application").select("id").execute()).toHaveLength(1);
  expect(await database.selectFrom("file").select("id").execute()).toHaveLength(1);
  expect(await database.selectFrom("account_avatar").select("id").execute()).toHaveLength(1);
});

test("an Application's Index Role carries its identifier, as a Role's identifier is unique across every Application", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  expect(indexRoleIdentifier("shop")).toBe("shop-index");
  expect(indexRoleIdentifier("a".repeat(100))).toBe(`${"a".repeat(94)}-index`);
  const shop = await createApplication(database, { ownerAccountId: ana.accountId, identifier: "shop" });
  if (!shop.created) throw new Error(shop.reason);
  // Marked as the Application's Index Role.
  expect(await database.selectFrom("role_index").select("application_id").execute()).toEqual([
    { application_id: shop.applicationId },
  ]);
  // Another Application's Role has the identifier its Index Role would have: taken, nothing written.
  await database.insertInto("role").values({ application_id: shop.applicationId, identifier: "Blog-Index" }).execute();
  expect(await createApplication(database, { ownerAccountId: ana.accountId, identifier: "blog" })).toEqual({
    created: false,
    reason: "defined-identifier-taken",
  });
  expect(
    (await listOwnedApplications(database, { accountId: ana.accountId })).items.map(({ identifier }) => identifier),
  ).toEqual(["shop"]);
  // Anything else still fails as it is.
  await expect(createApplication(database, { ownerAccountId: "nobody", identifier: "other" })).rejects.toThrow();
});
