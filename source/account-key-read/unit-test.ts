import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { readAccountKey } from "@sharadox/account-web-library/account-key-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_KEY, testSealed } from "@sharadox/account-web-library/test-account-key";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const { salt, wrappedKey, ...setup } = TEST_ACCOUNT_KEY;

test("reads the account's current keys, its recovery wrap and every passkey wrap; nothing before the setup", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  expect(await readAccountKey(database, { accountId: ana.accountId })).toBeUndefined();
  const passkeyId = (await registerTestPasskey(test_.server, ana.accountId)).passkeyId;
  const created = await createAccountKey(database, {
    accountId: ana.accountId,
    ...setup,
    passkeyWrap: { passkeyId, salt, wrappedKey },
  });
  if (!created.created) throw new Error("not created");
  // A newer generation (a rotation) is the current one.
  const { id } = await database
    .insertInto("account_key")
    .values({
      account_id: ana.accountId,
      generation: 2,
      encryption_public_key: setup.signingPublicKey,
      signing_public_key: setup.encryptionPublicKey,
      private_key_ciphertext: testSealed("account", 240, 9),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(await readAccountKey(database, { accountId: ana.accountId })).toEqual({
    accountKeyId: id,
    generation: 2,
    encryptionPublicKey: setup.signingPublicKey,
    signingPublicKey: setup.encryptionPublicKey,
    privateKeyCiphertext: testSealed("account", 240, 9),
    recoveryWrappedKey: null,
    passkeyWraps: [],
  });
  await database.deleteFrom("account_key").where("id", "=", id).execute();
  expect(await readAccountKey(database, { accountId: ana.accountId })).toEqual({
    accountKeyId: created.accountKeyId,
    generation: 1,
    encryptionPublicKey: setup.encryptionPublicKey,
    signingPublicKey: setup.signingPublicKey,
    privateKeyCiphertext: setup.privateKeyCiphertext,
    recoveryWrappedKey: setup.recoveryWrappedKey,
    passkeyWraps: [{ passkeyId, salt, wrappedKey }],
  });
});
