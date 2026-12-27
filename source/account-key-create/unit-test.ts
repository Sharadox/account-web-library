import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { asActor } from "@sharadox/account-web-library/actor";
import { createTestApplication, joinTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_KEY, testSealed } from "@sharadox/account-web-library/test-account-key";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const { salt, wrappedKey, ...setup } = TEST_ACCOUNT_KEY;

test("stores the first generation: public keys, sealed private keys, the recovery wrap and a passkey's, at once", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const passkeyId = (await registerTestPasskey(test_.server, ana.accountId)).passkeyId;
  const created = await createAccountKey(database, {
    accountId: ana.accountId,
    ...setup,
    passkeyWrap: { passkeyId, salt, wrappedKey },
    now: 5_000,
  });
  expect(created).toEqual({ created: true, accountKeyId: expect.any(String), generation: 1 });
  if (!created.created) throw new Error("not created");
  expect(
    await database
      .selectFrom("account_key")
      .select([
        "account_id",
        "generation",
        "encryption_public_key",
        "signing_public_key",
        "private_key_ciphertext",
        "created_at",
      ])
      .execute(),
  ).toEqual([
    {
      account_id: ana.accountId,
      generation: 1,
      encryption_public_key: setup.encryptionPublicKey,
      signing_public_key: setup.signingPublicKey,
      private_key_ciphertext: setup.privateKeyCiphertext,
      created_at: new Date(5_000),
    },
  ]);
  expect(
    await database.selectFrom("account_key_recovery_wrap").select(["account_key_id", "wrapped_key"]).execute(),
  ).toEqual([{ account_key_id: created.accountKeyId, wrapped_key: setup.recoveryWrappedKey }]);
  expect(
    await database
      .selectFrom("account_key_passkey_wrap")
      .select(["account_key_id", "passkey_id", "salt", "wrapped_key"])
      .execute(),
  ).toEqual([{ account_key_id: created.accountKeyId, passkey_id: passkeyId, salt, wrapped_key: wrappedKey }]);
});

test("refuses a second setup, and stores nothing when any part is wrong", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const bea = await createTestAccount(database, "Bea");
  const beas = (await registerTestPasskey(test_.server, bea.accountId)).passkeyId;
  const withoutPrf = (await registerTestPasskey(test_.server, ana.accountId, { prf: false })).passkeyId;
  const create = (input: Partial<Parameters<typeof createAccountKey>[1]>) =>
    createAccountKey(database, { accountId: ana.accountId, ...setup, ...input });
  for (const wrong of [
    { encryptionPublicKey: "short" },
    { signingPublicKey: `${setup.signingPublicKey}=` },
    { privateKeyCiphertext: "plain text" },
    { recoveryWrappedKey: undefined as unknown as string },
    { privateKeyCiphertext: `fe1.${testSealed("account").slice(5)}` },
    { passkeyWrap: { passkeyId: beas, salt: "nope", wrappedKey } },
  ])
    expect(await create(wrong)).toEqual({ created: false, reason: "invalid" });
  expect(await create({ passkeyWrap: { passkeyId: beas, salt, wrappedKey } })).toEqual({
    created: false,
    reason: "passkey",
  });
  expect(await create({ passkeyWrap: { passkeyId: withoutPrf, salt, wrappedKey } })).toEqual({
    created: false,
    reason: "passkey",
  });
  expect(await database.selectFrom("account_key").select("id").execute()).toEqual([]);
  expect(await create({})).toMatchObject({ created: true, generation: 1 });
  expect(await create({})).toEqual({ created: false, reason: "exists" });
  expect(await database.selectFrom("account_key").select("id").execute()).toHaveLength(1);
});

test("any other failure while storing is thrown, not taken for a second setup", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana");
  vi.spyOn(test_.server.database, "transaction").mockReturnValueOnce({
    execute: () => Promise.reject(new Error("the database is down")),
  } as never);
  await expect(createAccountKey(test_.server.database, { accountId: ana.accountId, ...setup })).rejects.toThrow(
    "the database is down",
  );
});

test("works inside a caller's transaction, recording its acting Application Account, and alone", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const hosting = await createTestApplication(database, ana.accountId, "account");
  await joinTestApplication(database, { accountId: ana.accountId, applicationId: hosting });
  const { passkeyId } = await registerTestPasskey(test_.server, ana.accountId);
  const { created, applicationAccountId } = await asActor(
    database,
    { accountId: ana.accountId, applicationId: hosting },
    async (transaction, applicationAccountId) => ({
      created: await createAccountKey(transaction, {
        accountId: ana.accountId,
        ...setup,
        passkeyWrap: { passkeyId, salt, wrappedKey },
      }),
      applicationAccountId,
    }),
  );
  expect(created).toMatchObject({ created: true });
  for (const table of ["account_key", "account_key_recovery_wrap", "account_key_passkey_wrap"] as const)
    expect(await database.selectFrom(table).select("created_by").execute()).toEqual([
      { created_by: applicationAccountId },
    ]);
  const bea = await createTestAccount(database, "Bea");
  expect(await createAccountKey(database, { accountId: bea.accountId, ...setup })).toMatchObject({ created: true });
});
