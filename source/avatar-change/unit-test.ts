import { afterEach, beforeEach, expect, test } from "vitest";
import { removeAvatar, setAvatar } from "@sharadox/account-web-library/avatar-change";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>');

/** The server's Application, owned by a first account. */
const application = async () => {
  const owner = await createTestAccount(test_.server.database, "owner");
  await test_.server.database
    .insertInto("application")
    .values({ identifier: "example", owner_account_id: owner.accountId })
    .execute();
  return owner;
};

test("stores the Avatar exactly as uploaded, with its file row, under the Application's folder", async () => {
  const { accountId } = await application();
  const result = await setAvatar(test_.server, { accountId, bytes: svg, contentType: "image/svg+xml", now: 1_000 });
  if (!result.changed) throw new Error(result.reason);
  expect(result.key).toBe(`development/account/avatar/${result.fileId}.svg`);
  expect(test_.server.fileStorage.objects.get(result.key)).toEqual({ bytes: svg, contentType: "image/svg+xml" });
  const file = await test_.server.database.selectFrom("file").selectAll().executeTakeFirstOrThrow();
  expect(file).toMatchObject({
    id: result.fileId,
    branch: "development",
    area: "account",
    thing: "avatar",
    extension: "svg",
    content_type: "image/svg+xml",
    byte_size: svg.length,
    created_at: new Date(1_000),
  });
  expect(await test_.server.database.selectFrom("account_avatar").select(["account_id", "file_id"]).execute()).toEqual([
    { account_id: accountId, file_id: result.fileId },
  ]);
});

test("changing it puts the new object, deletes the old one, then the old rows", async () => {
  const { accountId } = await application();
  const first = await setAvatar(test_.server, { accountId, bytes: svg, contentType: "image/svg+xml" });
  const second = await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png" });
  if (!first.changed || !second.changed) throw new Error("not changed");
  expect([...test_.server.fileStorage.objects.keys()]).toEqual([second.key]);
  expect(await test_.server.database.selectFrom("file").select("id").execute()).toEqual([{ id: second.fileId }]);
  expect(await test_.server.database.selectFrom("account_avatar").select("file_id").execute()).toEqual([
    { file_id: second.fileId },
  ]);
});

test("refuses what the check refuses, and without the server's Application or the account", async () => {
  const { accountId } = await createTestAccount(test_.server.database, "ana");
  expect(await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png" })).toEqual({
    changed: false,
    reason: "application",
  });
  await test_.server.database
    .insertInto("application")
    .values({ identifier: "example", owner_account_id: accountId })
    .execute();
  expect(await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/jpeg" })).toEqual({
    changed: false,
    reason: "mismatch",
  });
  expect(
    await setAvatar(test_.server, {
      accountId: "01900000-0000-7000-8000-000000000000",
      bytes: png,
      contentType: "image/png",
    }),
  ).toEqual({ changed: false, reason: "account" });
  expect(await test_.server.database.selectFrom("file").select("id").execute()).toEqual([]);
});

test("a smaller size limit when given", async () => {
  const { accountId } = await application();
  expect(await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png", maximumBytes: 4 })).toEqual({
    changed: false,
    reason: "size",
  });
});

test("leaves no row behind when storing fails", async () => {
  const { accountId } = await application();
  test_.server.fileStorage.put = async () => {
    throw new Error("storage down");
  };
  await expect(setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png" })).rejects.toThrow(
    "storage down",
  );
  expect(await test_.server.database.selectFrom("file").select("id").execute()).toEqual([]);
});

test("removing deletes the object first, then the rows; nothing to remove is fine", async () => {
  const { accountId } = await application();
  expect(await removeAvatar(test_.server, { accountId })).toEqual({ removed: false });
  await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png" });
  expect(await removeAvatar(test_.server, { accountId })).toEqual({ removed: true });
  expect(test_.server.fileStorage.objects.size).toBe(0);
  expect(await test_.server.database.selectFrom("file").select("id").execute()).toEqual([]);
  expect(await test_.server.database.selectFrom("account_avatar").select("id").execute()).toEqual([]);
});

test("a failed object deletion keeps the rows, so it can be tried again", async () => {
  const { accountId } = await application();
  await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png" });
  test_.server.fileStorage.remove = async () => {
    throw new Error("storage down");
  };
  await expect(removeAvatar(test_.server, { accountId })).rejects.toThrow("storage down");
  expect(await test_.server.database.selectFrom("account_avatar").select("id").execute()).toHaveLength(1);
});
