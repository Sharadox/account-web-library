import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { deleteAccountKeyPasskeyWrap } from "@sharadox/account-web-library/account-key-passkey-wrap-delete";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_KEY } from "@sharadox/account-web-library/test-account-key";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const { salt, wrappedKey, ...setup } = TEST_ACCOUNT_KEY;

test("deletes a passkey's wrap of the account's key (the passkey stays and still signs in); never another account's", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const bea = await createTestAccount(database, "Bea");
  const anas = await registerTestPasskey(test_.server, ana.accountId);
  const beas = await registerTestPasskey(test_.server, bea.accountId);
  for (const [account, passkey] of [
    [ana, anas],
    [bea, beas],
  ] as const)
    await createAccountKey(database, {
      accountId: account.accountId,
      ...setup,
      passkeyWrap: { passkeyId: passkey.passkeyId, salt, wrappedKey },
    });
  expect(await deleteAccountKeyPasskeyWrap(database, { accountId: ana.accountId, passkeyId: beas.passkeyId })).toEqual({
    deleted: false,
  });
  expect(await deleteAccountKeyPasskeyWrap(database, { accountId: ana.accountId, passkeyId: anas.passkeyId })).toEqual({
    deleted: true,
  });
  expect(await database.selectFrom("account_key_passkey_wrap").select("passkey_id").execute()).toEqual([
    { passkey_id: beas.passkeyId },
  ]);
  expect(await database.selectFrom("passkey").select("id").execute()).toHaveLength(2);
  expect(await deleteAccountKeyPasskeyWrap(database, { accountId: ana.accountId, passkeyId: "not an id" })).toEqual({
    deleted: false,
  });
});
