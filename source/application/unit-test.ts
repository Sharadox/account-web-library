import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication, deleteApplication, listOwnedApplications } from "@sharadox/account-web-library/application";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("creates an application with its Index Authorization Group, the owner in it", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const result = await createApplication(database, { ownerAccountId: ana.accountId, key: "shop", now: 1_000 });
  if (!result.created) throw new Error(result.reason);
  const groups = await database
    .selectFrom("authorization_group")
    .innerJoin(
      "account_authorization_group",
      "account_authorization_group.authorization_group_id",
      "authorization_group.id",
    )
    .select(["authorization_group.key", "authorization_group.application_id", "account_authorization_group.account_id"])
    .execute();
  expect(groups).toEqual([{ key: "index", application_id: result.applicationId, account_id: ana.accountId }]);
  expect(await listOwnedApplications(database, { accountId: ana.accountId })).toEqual([
    { id: result.applicationId, key: "shop", createdAt: new Date(1_000) },
  ]);
  expect((await createApplication(database, { ownerAccountId: ana.accountId, key: "blog" })).created).toBe(true);
  expect((await listOwnedApplications(database, { accountId: ana.accountId })).map(({ key }) => key)).toEqual([
    "blog",
    "shop",
  ]);
});

test("refuses an invalid or taken key", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  expect(await createApplication(database, { ownerAccountId: ana.accountId, key: "Shop" })).toEqual({
    created: false,
    reason: "key-invalid",
  });
  await createApplication(database, { ownerAccountId: ana.accountId, key: "shop" });
  expect(await createApplication(database, { ownerAccountId: ana.accountId, key: "shop" })).toEqual({
    created: false,
    reason: "key-taken",
  });
});

test("only the owner deletes it, its file objects first, then the files' rows and the application", async () => {
  const { database, fileStorage } = context.server;
  const ana = await createTestAccount(database, "ana");
  const bea = await createTestAccount(database, "bea");
  const created = await createApplication(database, { ownerAccountId: ana.accountId, key: "shop" });
  if (!created.created) throw new Error(created.reason);
  const file = await database
    .insertInto("file")
    .values({
      application_id: created.applicationId,
      area: "account/avatar",
      extension: "png",
      content_type: "image/png",
      byte_size: 3,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database.insertInto("account_avatar").values({ account_id: bea.accountId, file_id: file.id }).execute();
  const key = `development/account/avatar/${file.id}.png`;
  await fileStorage.put(key, new Uint8Array([1, 2, 3]), "image/png");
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
  expect(fileStorage.objects.has(key)).toBe(false);
  expect(await database.selectFrom("application").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("file").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("account_avatar").select("id").execute()).toEqual([]);
});

test("an application without files is deleted too", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const created = await createApplication(database, { ownerAccountId: ana.accountId, key: "empty" });
  if (!created.created) throw new Error(created.reason);
  expect(
    await deleteApplication(context.server, { actorAccountId: ana.accountId, applicationId: created.applicationId }),
  ).toEqual({
    deleted: true,
  });
});
