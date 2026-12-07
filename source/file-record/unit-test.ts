import { afterEach, beforeEach, expect, test } from "vitest";
import { deleteBranchRow, insertFile, readFiles } from "@sharadox/account-web-library/file-record";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const file = { area: "account", thing: "avatar", contentType: "image/png", byteSize: 3 } as const;

test("a file's row refers to its branch (a row added the first time), and has a row of its use's table and of its type's", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  const first = await insertFile(database, {
    ...file,
    applicationId,
    branch: "development",
    now: Date.UTC(2030, 0, 1),
  });
  expect(first.key).toBe(`development/account/avatar/${first.fileId}.png`);
  const second = await insertFile(database, {
    ...file,
    applicationId,
    branch: "feature.development",
    contentType: "image/jpeg",
  });
  expect(second.key).toBe(`feature.development/account/avatar/${second.fileId}.jpg`);
  expect(await readFiles(database, { fileIds: [first.fileId] })).toEqual([
    {
      fileId: first.fileId,
      applicationId,
      branch: "development",
      area: "account",
      thing: "avatar",
      contentType: "image/png",
      extension: "png",
      byteSize: 3,
      createdAt: new Date(Date.UTC(2030, 0, 1)),
      key: first.key,
    },
  ]);
  expect((await readFiles(database, { branch: "feature.development" })).map(({ fileId }) => fileId)).toEqual([
    second.fileId,
  ]);
  // Oldest first: the first was made in 2030.
  expect((await readFiles(database, { applicationId })).map(({ fileId }) => fileId)).toEqual([
    second.fileId,
    first.fileId,
  ]);
  expect(await readFiles(database, { fileIds: [] })).toEqual([]);
  expect(await database.selectFrom("file_png").select("file_id").execute()).toEqual([{ file_id: first.fileId }]);
  expect(await database.selectFrom("file_jpeg").select("file_id").execute()).toEqual([{ file_id: second.fileId }]);
  expect(await database.selectFrom("file_account_avatar").select("file_id").orderBy("file_id").execute()).toEqual(
    [first.fileId, second.fileId].sort().map((file_id) => ({ file_id })),
  );
  expect(await database.selectFrom("branch").select("identifier").orderBy("identifier").execute()).toEqual([
    { identifier: "development" },
    { identifier: "feature.development" },
  ]);
});

test("a branch's row goes only once its files are gone", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  const { fileId } = await insertFile(database, { ...file, applicationId, branch: "feature.development" });
  expect(await deleteBranchRow(database, "feature.development")).toBe(false);
  await database.deleteFrom("file").where("id", "=", fileId).execute();
  expect(await deleteBranchRow(database, "Feature.Development")).toBe(true);
  expect(await deleteBranchRow(database, "feature.development")).toBe(true);
  expect(await database.selectFrom("branch").selectAll().execute()).toEqual([]);
});

test("a media type or a use without a table of its own is refused, and nothing is stored", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  await expect(
    insertFile(database, { ...file, applicationId, branch: "index", contentType: "application/pdf" }),
  ).rejects.toThrow("application/pdf is no type of file");
  await expect(
    insertFile(database, { ...file, applicationId, branch: "index", area: "blog" as "account" }),
  ).rejects.toThrow("blog/avatar is no use of files");
  expect(await database.selectFrom("file").select("id").execute()).toEqual([]);
});

test("a file has exactly one type and one use, checked at commit; switching inside a transaction works", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  const { fileId } = await insertFile(database, { ...file, applicationId, branch: "index" });
  await expect(database.deleteFrom("file_png").where("file_id", "=", fileId).execute()).rejects.toThrow(
    "file has 0 type rows (exactly-one)",
  );
  await expect(database.insertInto("file_gif").values({ file_id: fileId }).execute()).rejects.toThrow(
    "file has 2 type rows (exactly-one)",
  );
  await expect(database.deleteFrom("file_account_avatar").where("file_id", "=", fileId).execute()).rejects.toThrow(
    "file has 0 type rows (exactly-one)",
  );
  await database.transaction().execute(async (transaction) => {
    await transaction.deleteFrom("file_png").where("file_id", "=", fileId).execute();
    await transaction.insertInto("file_webp").values({ file_id: fileId }).execute();
  });
  expect((await readFiles(database, { fileIds: [fileId] }))[0]).toMatchObject({
    contentType: "image/webp",
    extension: "webp",
  });
});
