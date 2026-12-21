import { afterEach, beforeEach, expect, test } from "vitest";
import { deleteBranchFiles } from "@sharadox/account-web-library/branch-file-delete";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestFile } from "@sharadox/account-web-library/test-file";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const orphan = "x.development/account/avatar/01900000-0000-7000-8000-000000000000.png";

test("deletes a branch's files (objects first, then rows), then any object left under its prefix", async () => {
  const { server } = context;
  const ana = await createTestAccount(server.database, "ana");
  const applicationId = await createTestApplication(server.database, ana.accountId);
  const avatar = await createTestFile(server, { applicationId, branch: "x.development", accountId: ana.accountId });
  await createTestFile(server, { applicationId, branch: "x.development" });
  const kept = await createTestFile(server, { applicationId });
  const near = await createTestFile(server, { applicationId, branch: "x.development-two" });
  await server.fileStorage.put(orphan, new Uint8Array([1]), "image/png");
  // Another application's object in the same bucket (another area) is left to it.
  const platform = "x.development/platform/item-photo/01900000-0000-7000-8000-000000000009.jpg";
  await server.fileStorage.put(platform, new Uint8Array([1]), "image/jpeg");
  expect(await deleteBranchFiles(server, { branch: "x.development" })).toEqual({ deleted: true, files: 2, objects: 1 });
  expect([...server.fileStorage.objects.keys()].sort()).toEqual([kept.key, near.key, platform].sort());
  expect(await server.database.selectFrom("file").select("id").orderBy("id").execute()).toEqual(
    [{ id: kept.fileId }, { id: near.fileId }].sort((a, b) => a.id.localeCompare(b.id)),
  );
  expect(await server.database.selectFrom("account_avatar").select("file_id").execute()).toEqual([]);
  expect(avatar.fileId).toBeDefined();
  expect(await deleteBranchFiles(server, { branch: "x.development" })).toEqual({ deleted: true, files: 0, objects: 0 });
});

test("refuses what isn't a branch name, the index and development branches, and its own branch", async () => {
  const { server } = context;
  expect(await deleteBranchFiles(server, { branch: "../index" })).toEqual({ deleted: false, reason: "branch-invalid" });
  expect(await deleteBranchFiles(server, { branch: "" })).toEqual({ deleted: false, reason: "branch-invalid" });
  for (const branch of ["index", "development"])
    expect(await deleteBranchFiles(server, { branch })).toEqual({ deleted: false, reason: "branch-protected" });
  const own = { ...server, application: { identifier: "example", branch: "own.development" } };
  expect(await deleteBranchFiles(own, { branch: "own.development" })).toEqual({
    deleted: false,
    reason: "branch-protected",
  });
});

test("stops when an object is still there after deleting it", async () => {
  const { server } = context;
  const ana = await createTestAccount(server.database, "ana");
  const applicationId = await createTestApplication(server.database, ana.accountId);
  const file = await createTestFile(server, { applicationId, branch: "x.development" });
  const { remove } = server.fileStorage;
  server.fileStorage.remove = async () => undefined;
  expect(await deleteBranchFiles(server, { branch: "x.development" })).toEqual({
    deleted: false,
    reason: "file-storage",
  });
  expect(await server.database.selectFrom("file").select("id").execute()).toEqual([{ id: file.fileId }]);
  server.fileStorage.remove = async (key) => (key === orphan ? undefined : remove(key));
  await server.fileStorage.put(orphan, new Uint8Array([1]), "image/png");
  expect(await deleteBranchFiles(server, { branch: "x.development" })).toEqual({
    deleted: false,
    reason: "file-storage",
  });
  expect(await server.database.selectFrom("file").select("id").execute()).toEqual([]);
});
