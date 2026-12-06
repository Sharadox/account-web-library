import { afterEach, beforeEach, expect, test } from "vitest";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestFile } from "@sharadox/account-web-library/test-file";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("a file row with its object, on the server's branch or another, as an account's Avatar when asked", async () => {
  const { database, fileStorage } = context.server;
  const ana = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, ana.accountId);
  const plain = await createTestFile(context.server, { applicationId });
  expect(plain.key).toBe(`development/account/avatar/${plain.fileId}.png`);
  expect(fileStorage.objects.get(plain.key)).toEqual({ bytes: new Uint8Array([1, 2, 3]), contentType: "image/png" });
  const avatar = await createTestFile(context.server, {
    applicationId,
    branch: "x.development",
    accountId: ana.accountId,
  });
  expect(avatar.key).toBe(`x.development/account/avatar/${avatar.fileId}.png`);
  expect(await database.selectFrom("account_avatar").select(["account_id", "file_id"]).execute()).toEqual([
    { account_id: ana.accountId, file_id: avatar.fileId },
  ]);
  expect(await database.selectFrom("file").select("byte_size").execute()).toEqual([{ byte_size: 3 }, { byte_size: 3 }]);
});
