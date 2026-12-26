import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { createAccessDeviceShare } from "@sharadox/account-web-library/access-device-share-create";
import { readAccessDeviceShare } from "@sharadox/account-web-library/access-device-share-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_KEY } from "@sharadox/account-web-library/test-account-key";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("an Access reads only its own share; another Access, even of the same account, gets nothing", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const applicationId = await createTestApplication(database, ana.accountId, "site");
  const phone = await createAccess(database, { type: "human", accountId: ana.accountId, applicationId });
  const laptop = await createAccess(database, { type: "human", accountId: ana.accountId, applicationId });
  await createAccessDeviceShare(test_.server, { accessId: phone.accessId, share: TEST_ACCOUNT_KEY.salt });
  expect(await readAccessDeviceShare(test_.server, { accessId: phone.accessId })).toBe(TEST_ACCOUNT_KEY.salt);
  expect(await readAccessDeviceShare(test_.server, { accessId: laptop.accessId })).toBeUndefined();
  expect(await readAccessDeviceShare(test_.server, { accessId: "not an id" })).toBeUndefined();
});

test("a share under another server's key doesn't open", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const applicationId = await createTestApplication(database, ana.accountId, "site");
  const phone = await createAccess(database, { type: "human", accountId: ana.accountId, applicationId });
  await createAccessDeviceShare(test_.server, { accessId: phone.accessId, share: TEST_ACCOUNT_KEY.salt });
  const other = { ...test_.server, secret: "another-root-secret-of-at-least-thirty-two-characters" };
  await expect(readAccessDeviceShare(other, { accessId: phone.accessId })).rejects.toThrow();
});
