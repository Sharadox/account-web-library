import { afterEach, beforeEach, expect, test } from "vitest";
import { removeFiles } from "@sharadox/account-web-library/file-delete";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestFile } from "@sharadox/account-web-library/test-file";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("deletes the objects, confirms they are gone, then the rows pointing to them and the file rows", async () => {
  const { server } = context;
  const ana = await createTestAccount(server.database, "ana");
  const applicationId = await createTestApplication(server.database, ana.accountId);
  const avatar = await createTestFile(server, { applicationId, accountId: ana.accountId });
  const other = await createTestFile(server, { applicationId, branch: "x.development" });
  const kept = await createTestFile(server, { applicationId });
  expect(await removeFiles(server, { fileIds: [avatar.fileId, other.fileId] })).toEqual({ removed: true, count: 2 });
  expect([...server.fileStorage.objects.keys()]).toEqual([kept.key]);
  expect(await server.database.selectFrom("file").select("id").execute()).toEqual([{ id: kept.fileId }]);
  expect(await server.database.selectFrom("account_avatar").select("id").execute()).toEqual([]);
});

test("nothing to remove, and unknown ids, are fine", async () => {
  expect(await removeFiles(context.server, { fileIds: [] })).toEqual({ removed: true, count: 0 });
  expect(await removeFiles(context.server, { fileIds: ["01900000-0000-7000-8000-000000000000"] })).toEqual({
    removed: true,
    count: 0,
  });
});

test("stops and refuses, keeping every row, when an object is still there after deleting it", async () => {
  const { server } = context;
  const ana = await createTestAccount(server.database, "ana");
  const applicationId = await createTestApplication(server.database, ana.accountId);
  const first = await createTestFile(server, { applicationId });
  const second = await createTestFile(server, { applicationId, accountId: ana.accountId });
  const removed: string[] = [];
  server.fileStorage.remove = async (key) => void removed.push(key);
  expect(await removeFiles(server, { fileIds: [first.fileId, second.fileId] })).toEqual({
    removed: false,
    reason: "file-storage",
  });
  expect(removed).toHaveLength(1);
  expect(await server.database.selectFrom("file").select("id").execute()).toHaveLength(2);
  expect(await server.database.selectFrom("account_avatar").select("id").execute()).toHaveLength(1);
});

test("a failing storage throws, keeping the rows", async () => {
  const { server } = context;
  const ana = await createTestAccount(server.database, "ana");
  const applicationId = await createTestApplication(server.database, ana.accountId);
  const file = await createTestFile(server, { applicationId });
  server.fileStorage.remove = async () => {
    throw new Error("storage down");
  };
  await expect(removeFiles(server, { fileIds: [file.fileId] })).rejects.toThrow("storage down");
  expect(await server.database.selectFrom("file").select("id").execute()).toHaveLength(1);
});

test("joins a caller's transaction (acting as an Application Account): its rows go only with it", async () => {
  const { server } = context;
  const ana = await createTestAccount(server.database, "ana");
  const applicationId = await createTestApplication(server.database, ana.accountId);
  const file = await createTestFile(server, { applicationId });
  await server.database.transaction().execute(async (transaction) => {
    expect(await removeFiles({ ...server, database: transaction }, { fileIds: [file.fileId] })).toEqual({
      removed: true,
      count: 1,
    });
  });
  expect(await server.database.selectFrom("file").select("id").execute()).toEqual([]);
});
