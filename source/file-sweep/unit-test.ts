import { afterEach, beforeEach, expect, test } from "vitest";
import { sweepOrphanFiles } from "@sharadox/account-web-library/file-sweep";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestFile } from "@sharadox/account-web-library/test-file";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const DAY = 86_400_000;

test("deletes the objects of the server branch's account area older than a day that no file row has", async () => {
  const { server } = context;
  const { fileStorage } = server;
  expect(await sweepOrphanFiles(server)).toBe(0);
  const ana = await createTestAccount(server.database, "ana");
  const applicationId = await createTestApplication(server.database, ana.accountId);
  const kept = await createTestFile(server, { applicationId, accountId: ana.accountId });
  const otherBranch = await createTestFile(server, { applicationId, branch: "x.development" });
  const put = async (key: string, at: number) => {
    await fileStorage.put(key, new Uint8Array([1]), "image/png");
    fileStorage.modified.set(key, new Date(at));
  };
  const orphan = "development/account/avatar/01900000-0000-7000-8000-000000000000.png";
  const recent = "development/account/avatar/01900000-0000-7000-8000-000000000001.png";
  const renamed = kept.key.replace(/\.png$/, ".gif");
  const strange = "development/account/notes";
  // Another application's object in the same bucket (another area) is never swept from here.
  const platform = "development/platform/item-photo/01900000-0000-7000-8000-000000000003.jpg";
  const foreign = "x.development/account/avatar/01900000-0000-7000-8000-000000000002.png";
  await put(orphan, 0);
  await put(recent, DAY);
  await put(renamed, 0);
  await put(strange, 0);
  await put(foreign, 0);
  await put(platform, 0);
  fileStorage.modified.set(kept.key, new Date(0));
  expect(await sweepOrphanFiles(server, { now: DAY + 1_000 })).toBe(3);
  expect([...fileStorage.objects.keys()].sort()).toEqual([kept.key, otherBranch.key, foreign, platform, recent].sort());
  expect(await sweepOrphanFiles(server)).toBe(1);
  expect(await sweepOrphanFiles(server)).toBe(0);
  expect([...fileStorage.objects.keys()].sort()).toEqual([kept.key, otherBranch.key, foreign, platform].sort());
});
