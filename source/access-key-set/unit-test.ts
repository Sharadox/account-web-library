import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { readAccessKey, setAccessKey } from "@sharadox/account-web-library/access-key-set";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_KEY } from "@sharadox/account-web-library/test-account-key";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const { encryptionPublicKey, signingPublicKey } = TEST_ACCOUNT_KEY;

test("an artificial-intelligence Access registers its own public keys, a new pair replacing the old", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const applicationId = await createTestApplication(database, ana.accountId, "site");
  const agent = await createAccess(database, {
    type: "artificial-intelligence",
    accountId: ana.accountId,
    applicationId,
  });
  expect(await readAccessKey(database, { accountId: ana.accountId, accessId: agent.accessId })).toBeUndefined();
  expect(
    await setAccessKey(database, { accessId: agent.accessId, encryptionPublicKey, signingPublicKey, now: 0 }),
  ).toEqual({
    set: true,
  });
  await setAccessKey(database, { accessId: agent.accessId, encryptionPublicKey: signingPublicKey, signingPublicKey });
  expect(await readAccessKey(database, { accountId: ana.accountId, accessId: agent.accessId })).toEqual({
    encryptionPublicKey: signingPublicKey,
    signingPublicKey,
  });
  const bea = await createTestAccount(database, "Bea");
  expect(await readAccessKey(database, { accountId: bea.accountId, accessId: agent.accessId })).toBeUndefined();
  expect(await readAccessKey(database, { accountId: ana.accountId, accessId: "not an id" })).toBeUndefined();
});

test("refuses other types of Access and malformed keys", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const applicationId = await createTestApplication(database, ana.accountId, "site");
  for (const type of ["human", "application"] as const) {
    const access = await createAccess(database, { type, accountId: ana.accountId, applicationId });
    expect(await setAccessKey(database, { accessId: access.accessId, encryptionPublicKey, signingPublicKey })).toEqual({
      set: false,
      reason: "type",
    });
  }
  const agent = await createAccess(database, {
    type: "artificial-intelligence",
    accountId: ana.accountId,
    applicationId,
  });
  expect(
    await setAccessKey(database, { accessId: agent.accessId, encryptionPublicKey: "short", signingPublicKey }),
  ).toEqual({ set: false, reason: "invalid" });
  expect(await database.selectFrom("access_key").select("id").execute()).toEqual([]);
});
