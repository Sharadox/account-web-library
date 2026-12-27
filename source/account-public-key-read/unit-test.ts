import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { findAccountPublicKey, readAccountPublicKey } from "@sharadox/account-web-library/account-public-key-read";
import { decodeBase64Url } from "@sharadox/end-to-end-encryption-web-library/base-64-url";
import { fingerprint } from "@sharadox/end-to-end-encryption-web-library/fingerprint";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_SETUP } from "@sharadox/account-web-library/test-account-key";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const setup = TEST_ACCOUNT_SETUP;

test("gives a signed-in caller the current public keys of the account with an Identifier, whatever its case", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const bea = await createTestAccount(database, "Bea");
  await createAccountKey(database, { accountId: bea.accountId, ...setup });
  expect(await readAccountPublicKey(test_.server, { accountId: ana.accountId, identifier: "BEA", now: 0 })).toEqual({
    allowed: true,
    publicKey: {
      accountId: bea.accountId,
      identifier: "Bea",
      generation: 1,
      encryptionPublicKey: setup.encryptionPublicKey,
      signingPublicKey: setup.signingPublicKey,
      fingerprint: await fingerprint({
        encryptionPublicKey: decodeBase64Url(setup.encryptionPublicKey),
        signingPublicKey: decodeBase64Url(setup.signingPublicKey),
      }),
    },
  });
});

test("looks up by account id too, with the same answer and limit; never a Name", async () => {
  const { database } = test_.server;
  const server = { ...test_.server, limits: { publicKeyReadsPerAccount: { capacity: 2, refillPerSecond: 1 / 10 } } };
  const ana = await createTestAccount(database, "Ana");
  const bea = await createTestAccount(database, "Bea");
  await createAccountKey(database, { accountId: bea.accountId, ...setup });
  const byIdentifier = await readAccountPublicKey(server, { accountId: ana.accountId, identifier: "bea", now: 0 });
  const byAccount = await readAccountPublicKey(server, { accountId: ana.accountId, account: bea.accountId, now: 0 });
  expect(byAccount).toEqual(byIdentifier);
  expect(byAccount.allowed && byAccount.publicKey && Object.keys(byAccount.publicKey).sort()).toEqual([
    "accountId",
    "encryptionPublicKey",
    "fingerprint",
    "generation",
    "identifier",
    "signingPublicKey",
  ]);
  // Both lookups share the caller's limit.
  expect(
    await readAccountPublicKey(server, { accountId: ana.accountId, account: bea.accountId, now: 0 }),
  ).toMatchObject({ allowed: false });
  // Unknown, malformed or without keys: null, alike.
  for (const account of ["01a2b5ea-0000-7000-8000-000000000000", "not a uuid", ana.accountId])
    expect(await findAccountPublicKey(test_.server, { account })).toBeNull();
  expect((await findAccountPublicKey(test_.server, { account: bea.accountId }))?.identifier).toBe("Bea");
});

test("an Identifier nobody has, one without keys and a malformed one all give nothing, alike", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  await createTestAccount(database, "Bea");
  for (const identifier of ["Bea", "nobody", "not an identifier!", ""])
    expect(await readAccountPublicKey(test_.server, { accountId: ana.accountId, identifier, now: 0 })).toEqual({
      allowed: true,
      publicKey: null,
    });
});

test("each caller may read only so many (the server's publicKeyReadsPerAccount), then waits", async () => {
  const { database } = test_.server;
  const server = { ...test_.server, limits: { publicKeyReadsPerAccount: { capacity: 1, refillPerSecond: 1 / 10 } } };
  const ana = await createTestAccount(database, "Ana");
  const bea = await createTestAccount(database, "Bea");
  const read = (accountId: string) => readAccountPublicKey(server, { accountId, identifier: "Bea", now: 0 });
  expect(await read(ana.accountId)).toMatchObject({ allowed: true });
  expect(await read(ana.accountId)).toEqual({ allowed: false, retryAfterSeconds: 10 });
  expect(await read(bea.accountId)).toMatchObject({ allowed: true });
});
