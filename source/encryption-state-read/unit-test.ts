import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { setAccountKeyRecovery } from "@sharadox/account-web-library/account-key-recovery-set";
import { readEncryptionState } from "@sharadox/account-web-library/encryption-state-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_KEY, TEST_ACCOUNT_SETUP, testSealed } from "@sharadox/account-web-library/test-account-key";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("before the setup: not set up, and each passkey with whether its device could open the data", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const withPrf = await registerTestPasskey(test_.server, ana.accountId);
  const withoutPrf = await registerTestPasskey(test_.server, ana.accountId, { prf: false });
  expect(await readEncryptionState(database, { accountId: ana.accountId })).toEqual({
    accountId: ana.accountId,
    setUp: false,
    generation: null,
    recoveryPhraseMadeAt: null,
    passkeys: [
      {
        passkeyId: withoutPrf.passkeyId,
        authenticationMethodId: withoutPrf.authenticationMethodId,
        createdAt: expect.any(Date),
        prf: false,
        opensData: false,
      },
      {
        passkeyId: withPrf.passkeyId,
        authenticationMethodId: withPrf.authenticationMethodId,
        createdAt: expect.any(Date),
        prf: true,
        opensData: false,
      },
    ],
  });
});

test("set up: its generation, when the recovery phrase was made (again), and which passkeys open the data", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const opening = await registerTestPasskey(test_.server, ana.accountId);
  const other = await registerTestPasskey(test_.server, ana.accountId);
  const { salt, wrappedKey } = TEST_ACCOUNT_KEY;
  await createAccountKey(database, {
    accountId: ana.accountId,
    ...TEST_ACCOUNT_SETUP,
    passkeyWrap: { passkeyId: opening.passkeyId, salt, wrappedKey },
    now: 5_000,
  });
  const state = await readEncryptionState(database, { accountId: ana.accountId });
  expect(state).toMatchObject({ setUp: true, generation: 1, recoveryPhraseMadeAt: expect.any(Date) });
  expect(state.passkeys.map(({ passkeyId, opensData }) => [passkeyId, opensData])).toEqual([
    [other.passkeyId, false],
    [opening.passkeyId, true],
  ]);
  const made = state.recoveryPhraseMadeAt!;
  await new Promise((resolve) => setTimeout(resolve, 5));
  await setAccountKeyRecovery(database, { accountId: ana.accountId, wrappedKey: testSealed("recovery", 48, 9) });
  const again = await readEncryptionState(database, { accountId: ana.accountId });
  expect(again.recoveryPhraseMadeAt!.getTime()).toBeGreaterThan(made.getTime());
  const bea = await createTestAccount(database, "Bea");
  expect(await readEncryptionState(database, { accountId: bea.accountId })).toMatchObject({
    setUp: false,
    passkeys: [],
  });
});
