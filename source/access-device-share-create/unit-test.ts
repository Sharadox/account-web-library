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

const share = TEST_ACCOUNT_KEY.salt;

test("keeps an Access's device share encrypted with the server's key, a new one replacing the old", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const applicationId = await createTestApplication(database, ana.accountId, "site");
  const access = await createAccess(database, { type: "human", accountId: ana.accountId, applicationId });
  expect(await createAccessDeviceShare(test_.server, { accessId: access.accessId, share, now: 0 })).toEqual({
    created: true,
  });
  const [stored] = await database.selectFrom("access_device_share").select("share_ciphertext").execute();
  expect(stored!.share_ciphertext).not.toContain(share);
  expect(await readAccessDeviceShare(test_.server, { accessId: access.accessId })).toBe(share);
  const newer = TEST_ACCOUNT_KEY.encryptionPublicKey;
  await createAccessDeviceShare(test_.server, { accessId: access.accessId, share: newer });
  expect(await readAccessDeviceShare(test_.server, { accessId: access.accessId })).toBe(newer);
  expect(await database.selectFrom("access_device_share").select("id").execute()).toHaveLength(1);
});

test("refuses a malformed share; the share goes with its Access (signing out)", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const applicationId = await createTestApplication(database, ana.accountId, "site");
  const access = await createAccess(database, { type: "human", accountId: ana.accountId, applicationId });
  expect(await createAccessDeviceShare(test_.server, { accessId: access.accessId, share: "short" })).toEqual({
    created: false,
    reason: "invalid",
  });
  await createAccessDeviceShare(test_.server, { accessId: access.accessId, share });
  await database.deleteFrom("access").where("id", "=", access.accessId).execute();
  expect(await readAccessDeviceShare(test_.server, { accessId: access.accessId })).toBeUndefined();
});
