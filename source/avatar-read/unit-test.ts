import { afterEach, beforeEach, expect, test } from "vitest";
import { setAvatar } from "@sharadox/account-web-library/avatar-change";
import { createTestImage } from "@sharadox/account-web-library/test-image";
import { readAvatar, readAvatarObject } from "@sharadox/account-web-library/avatar-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const png = await createTestImage("png");

test("reads an account's Avatar and serves its object by file id", async () => {
  const { accountId } = await createTestAccount(test_.server.database, "ana");
  await test_.server.database
    .insertInto("application")
    .values({ identifier: "example", owner_account_id: accountId })
    .execute();
  expect(await readAvatar(test_.server, { accountId })).toBeUndefined();
  const result = await setAvatar(test_.server, { accountId, bytes: png, contentType: "image/png", now: 1_000 });
  if (!result.changed) throw new Error(result.reason);
  expect(await readAvatar(test_.server, { accountId })).toEqual({
    fileId: result.fileId,
    key: result.key,
    contentType: "image/png",
    byteSize: png.length,
    createdAt: new Date(1_000),
  });
  expect(await readAvatarObject(test_.server, { fileId: result.fileId })).toEqual({
    bytes: png,
    contentType: "image/png",
  });
  expect(await readAvatarObject(test_.server, { fileId: "01900000-0000-7000-8000-000000000000" })).toBeUndefined();
});
