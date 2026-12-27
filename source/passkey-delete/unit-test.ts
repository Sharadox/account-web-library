import { afterEach, beforeEach, expect, test } from "vitest";
import { deletePasskey } from "@sharadox/account-web-library/passkey-delete";
import { startPasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-start";
import { completePasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-complete";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { TEST_ACCOUNT_KEY } from "@sharadox/account-web-library/test-account-key";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const relyingParty = { identifier: "example.com", name: "Example", origins: ["https://example.com"] };

test("deletes the account's passkey with its wrap; never a Contact method or another account's", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const bea = await createTestAccount(database, "Bea");
  const { challenge } = await startPasskeyRegistration(test_.server, { accountId: ana.accountId, relyingParty });
  const added = await completePasskeyRegistration(test_.server, {
    accountId: ana.accountId,
    relyingParty,
    response: createTestPasskey().register(challenge, { prf: { enabled: true }, transports: ["internal"] }),
  });
  if (!added.added) throw new Error("not added");
  await createAccountKey(database, {
    accountId: ana.accountId,
    ...TEST_ACCOUNT_KEY,
    passkeyWrap: { passkeyId: added.passkeyId, salt: TEST_ACCOUNT_KEY.salt, wrappedKey: TEST_ACCOUNT_KEY.wrappedKey },
  });
  const remove = (accountId: string, authenticationMethodId: string) =>
    deletePasskey(database, { accountId, authenticationMethodId });
  expect(await remove(bea.accountId, added.authenticationMethodId)).toEqual({ deleted: false });
  expect(await remove(ana.accountId, ana.authenticationMethodId)).toEqual({ deleted: false });
  expect(await remove(ana.accountId, added.authenticationMethodId)).toEqual({ deleted: true });
  for (const table of ["passkey", "passkey_prf", "passkey_transport_internal", "account_key_passkey_wrap"] as const)
    expect(await database.selectFrom(table).select("id").execute()).toEqual([]);
  expect(await database.selectFrom("device_authentication_method").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("account_key_recovery_wrap").select("id").execute()).toHaveLength(1);
});
