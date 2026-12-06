import { afterEach, beforeEach, expect, test } from "vitest";
import { deleteBranchRow, insertFile, readFiles } from "@sharadox/account-web-library/file-record";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const file = { area: "account", thing: "avatar", contentType: "image/png", extension: "png", byteSize: 3 };

test("a file's row refers to its branch, area, thing and type, each a row added the first time", async () => {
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
    contentType: "application/pdf",
    extension: "pdf",
  });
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
  expect(
    await database.selectFrom("file_type").select("identifier").where("content_type", "=", "application/pdf").execute(),
  ).toEqual([{ identifier: "file-pdf" }]);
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
