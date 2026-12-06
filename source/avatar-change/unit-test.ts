import { readFiles } from "@sharadox/account-web-library/file-record";
import { afterEach, beforeEach, expect, test } from "vitest";
import { removeAvatar, setAvatar } from "@sharadox/account-web-library/avatar-change";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestImage } from "@sharadox/account-web-library/test-image";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const png = await createTestImage("png");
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
  const result = await setAvatar(test_.server, {
    accountId,
    bytes: svg,
    contentType: "image/svg+xml",
    fileName: "me.svg",
    now: 1_000,
  });
  if (!result.changed) throw new Error(result.reason);
  expect(result.key).toBe(`development/account/avatar/${result.fileId}.svg`);
  expect(test_.server.fileStorage.objects.get(result.key)).toEqual({ bytes: svg, contentType: "image/svg+xml" });
  expect(await readFiles(test_.server.database, { fileIds: [result.fileId] })).toMatchObject([
    {
      fileId: result.fileId,
      branch: "development",
      area: "account",
      thing: "avatar",
      extension: "svg",
      contentType: "image/svg+xml",
      byteSize: svg.length,
      createdAt: new Date(1_000),
    },
  ]);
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
  expect(await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png", fileName: "a.jpg" })).toEqual(
    {
      changed: false,
      reason: "extension",
    },
  );
  expect(
    await setAvatar(test_.server, {
      accountId,
      bytes: new Uint8Array([...png, ...new TextEncoder().encode("<html>")]),
      contentType: "image/png",
    }),
  ).toEqual({ changed: false, reason: "polyglot" });
  expect(
    await setAvatar(test_.server, {
      accountId: "01900000-0000-7000-8000-000000000000",
      bytes: png,
      contentType: "image/png",
    }),
  ).toEqual({ changed: false, reason: "account" });
  expect(await test_.server.database.selectFrom("file").select("id").execute()).toEqual([]);
});

test("smaller limits when given", async () => {
  const { accountId } = await application();
  expect(await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png", maximumBytes: 4 })).toEqual({
    changed: false,
    reason: "size",
  });
  for (const limit of [{ maximumWidth: 1 }, { maximumHeight: 1 }, { maximumPixels: 3 }])
    expect(await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png", ...limit })).toEqual({
      changed: false,
      reason: "dimensions",
    });
});

test("when the old object can't be deleted, the old Avatar stays and the new one goes", async () => {
  const { accountId } = await application();
  const first = await setAvatar(test_.server, { accountId, bytes: svg, contentType: "image/svg+xml" });
  if (!first.changed) throw new Error(first.reason);
  const { remove } = test_.server.fileStorage;
  test_.server.fileStorage.remove = async (key) => (key === first.key ? undefined : remove(key));
  expect(await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png" })).toEqual({
    changed: false,
    reason: "file-storage",
  });
  expect([...test_.server.fileStorage.objects.keys()]).toEqual([first.key]);
  expect(await test_.server.database.selectFrom("file").select("id").execute()).toEqual([{ id: first.fileId }]);
  expect(await test_.server.database.selectFrom("account_avatar").select("file_id").execute()).toEqual([
    { file_id: first.fileId },
  ]);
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
  test_.server.fileStorage.remove = async () => undefined;
  expect(await removeAvatar(test_.server, { accountId })).toEqual({ removed: false, reason: "file-storage" });
  test_.server.fileStorage.remove = async () => {
    throw new Error("storage down");
  };
  await expect(removeAvatar(test_.server, { accountId })).rejects.toThrow("storage down");
  expect(await test_.server.database.selectFrom("account_avatar").select("id").execute()).toHaveLength(1);
});
