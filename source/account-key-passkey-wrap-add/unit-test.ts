import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { addAccountKeyPasskeyWrap } from "@sharadox/account-web-library/account-key-passkey-wrap-add";
import { asActor } from "@sharadox/account-web-library/actor";
import { createTestApplication, joinTestApplication } from "@sharadox/account-web-library/test-application";
import { readAccountKey } from "@sharadox/account-web-library/account-key-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_KEY, testSealed } from "@sharadox/account-web-library/test-account-key";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const { salt, wrappedKey, ...setup } = TEST_ACCOUNT_KEY;

test("wraps the current account key with one of the account's passkeys, replacing its earlier wrap", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const { passkeyId } = await registerTestPasskey(test_.server, ana.accountId);
  expect(await addAccountKeyPasskeyWrap(database, { accountId: ana.accountId, passkeyId, salt, wrappedKey })).toEqual({
    added: false,
    reason: "key",
  });
  await createAccountKey(database, { accountId: ana.accountId, ...setup });
  expect(await addAccountKeyPasskeyWrap(database, { accountId: ana.accountId, passkeyId, salt, wrappedKey })).toEqual({
    added: true,
  });
  const newer = testSealed("passkey", 48, 8);
  await addAccountKeyPasskeyWrap(database, { accountId: ana.accountId, passkeyId, salt, wrappedKey: newer });
  expect((await readAccountKey(database, { accountId: ana.accountId }))!.passkeyWraps).toEqual([
    { passkeyId, salt, wrappedKey: newer },
  ]);
});

test("a passkey that wasn't known to give PRF is marked as giving it once its output wrapped the key", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const { passkeyId } = await registerTestPasskey(test_.server, ana.accountId, { prf: false });
  await createAccountKey(database, { accountId: ana.accountId, ...setup });
  expect(await addAccountKeyPasskeyWrap(database, { accountId: ana.accountId, passkeyId, salt, wrappedKey })).toEqual({
    added: true,
  });
  expect(await database.selectFrom("passkey_prf").select("passkey_id").execute()).toEqual([{ passkey_id: passkeyId }]);
});

test("refuses another account's passkey and malformed values", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const bea = await createTestAccount(database, "Bea");
  const beas = await registerTestPasskey(test_.server, bea.accountId);
  const { passkeyId } = await registerTestPasskey(test_.server, ana.accountId);
  await createAccountKey(database, { accountId: ana.accountId, ...setup });
  const add = (input: Partial<Parameters<typeof addAccountKeyPasskeyWrap>[1]>) =>
    addAccountKeyPasskeyWrap(database, { accountId: ana.accountId, passkeyId, salt, wrappedKey, ...input });
  expect(await add({ passkeyId: beas.passkeyId })).toEqual({ added: false, reason: "passkey" });
  expect(await add({ passkeyId: "not an id" })).toEqual({ added: false, reason: "passkey" });
  expect(await add({ salt: "short" })).toEqual({ added: false, reason: "invalid" });
  expect(await add({ wrappedKey: "plain" })).toEqual({ added: false, reason: "invalid" });
  expect(await database.selectFrom("account_key_passkey_wrap").select("id").execute()).toEqual([]);
});

test("works inside a caller's transaction, recording its acting Application Account, and alone", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const hosting = await createTestApplication(database, ana.accountId, "account");
  await joinTestApplication(database, { accountId: ana.accountId, applicationId: hosting });
  const { passkeyId } = await registerTestPasskey(test_.server, ana.accountId, { prf: false });
  await createAccountKey(database, { accountId: ana.accountId, ...setup });
  const { added, applicationAccountId } = await asActor(
    database,
    { accountId: ana.accountId, applicationId: hosting },
    async (transaction, applicationAccountId) => ({
      added: await addAccountKeyPasskeyWrap(transaction, { accountId: ana.accountId, passkeyId, salt, wrappedKey }),
      applicationAccountId,
    }),
  );
  expect(added).toEqual({ added: true });
  for (const table of ["account_key_passkey_wrap", "passkey_prf"] as const)
    expect(await database.selectFrom(table).select("created_by").execute()).toEqual([
      { created_by: applicationAccountId },
    ]);
  const other = await registerTestPasskey(test_.server, ana.accountId);
  expect(
    await addAccountKeyPasskeyWrap(database, {
      accountId: ana.accountId,
      passkeyId: other.passkeyId,
      salt,
      wrappedKey,
    }),
  ).toEqual({ added: true });
});
