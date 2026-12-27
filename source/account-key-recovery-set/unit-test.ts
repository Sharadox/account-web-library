import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { readAccountKey } from "@sharadox/account-web-library/account-key-read";
import { setAccountKeyRecovery } from "@sharadox/account-web-library/account-key-recovery-set";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_SETUP, testSealed } from "@sharadox/account-web-library/test-account-key";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const setup = TEST_ACCOUNT_SETUP;

test("a new recovery phrase's wrap replaces the old one at once, on the current generation", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const newer = testSealed("recovery", 48, 9);
  expect(await setAccountKeyRecovery(database, { accountId: ana.accountId, wrappedKey: newer })).toEqual({
    set: false,
    reason: "key",
  });
  await createAccountKey(database, { accountId: ana.accountId, ...setup });
  expect(await setAccountKeyRecovery(database, { accountId: ana.accountId, wrappedKey: "plain" })).toEqual({
    set: false,
    reason: "invalid",
  });
  expect(await setAccountKeyRecovery(database, { accountId: ana.accountId, wrappedKey: newer })).toEqual({ set: true });
  expect((await readAccountKey(database, { accountId: ana.accountId }))!.recoveryWrappedKey).toBe(newer);
  expect(await database.selectFrom("account_key_recovery_wrap").select("id").execute()).toHaveLength(1);
  // A generation without its wrap yet (a rotation under way) gets one.
  await database
    .insertInto("account_key")
    .values({
      account_id: ana.accountId,
      generation: 2,
      ...{
        encryption_public_key: setup.encryptionPublicKey,
        signing_public_key: setup.signingPublicKey,
        private_key_ciphertext: setup.privateKeyCiphertext,
      },
    })
    .execute();
  expect(await setAccountKeyRecovery(database, { accountId: ana.accountId, wrappedKey: newer })).toEqual({ set: true });
  expect(await database.selectFrom("account_key_recovery_wrap").select("id").execute()).toHaveLength(2);
});
