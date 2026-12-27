import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { startPasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-start";
import { completePasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-complete";
import { asActor } from "@sharadox/account-web-library/actor";
import { createTestApplication, joinTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestPasskey } from "@sharadox/account-web-library/test-passkey";
import type { TestPasskeyOptions } from "@sharadox/account-web-library/test-passkey/type";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const relyingParty = {
  identifier: "example.com",
  name: "Example",
  origins: ["https://example.com", "https://account.example.com"],
};

/** Registers a test passkey for the account, answering a fresh challenge as `options` say. */
const register = async (
  accountId: string,
  passkey = createTestPasskey(),
  options: TestPasskeyOptions = {},
  extra: { required?: boolean; now?: number; challenge?: string } = {},
) => {
  const challenge =
    extra.challenge ?? (await startPasskeyRegistration(test_.server, { accountId, relyingParty, now: 0 })).challenge;
  return completePasskeyRegistration(test_.server, {
    accountId,
    relyingParty,
    response: passkey.register(challenge, options),
    ...(extra.required === undefined ? {} : { required: extra.required }),
    now: extra.now ?? 1_000,
  });
};

test("stores a passkey as a Device Authentication Method of the account, with its PRF and transports", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const passkey = createTestPasskey();
  const added = await register(ana.accountId, passkey, {
    prf: { enabled: true },
    transports: ["internal", "hybrid", "carrier-pigeon"],
    origin: "https://account.example.com",
  });
  expect(added).toEqual({
    added: true,
    authenticationMethodId: expect.any(String),
    passkeyId: expect.any(String),
    prf: true,
  });
  if (!added.added) throw new Error("not added");
  const row = await database
    .selectFrom("passkey")
    .innerJoin(
      "device_authentication_method",
      "device_authentication_method.id",
      "passkey.device_authentication_method_id",
    )
    .innerJoin(
      "authentication_method",
      "authentication_method.id",
      "device_authentication_method.authentication_method_id",
    )
    .select([
      "passkey.id",
      "passkey.credential_identifier",
      "passkey.sign_count",
      "passkey.public_key",
      "authentication_method.id as method",
      "authentication_method.account_id",
      "authentication_method.created_at",
    ])
    .executeTakeFirstOrThrow();
  expect(row).toMatchObject({
    id: added.passkeyId,
    credential_identifier: passkey.credentialIdentifier,
    method: added.authenticationMethodId,
    account_id: ana.accountId,
    created_at: new Date(1_000),
  });
  expect(Number(row.sign_count)).toBe(0);
  expect(row.public_key.length).toBeGreaterThan(64);
  expect(await database.selectFrom("passkey_prf").select("passkey_id").execute()).toEqual([
    { passkey_id: added.passkeyId },
  ]);
  for (const [table, present] of [
    ["passkey_transport_internal", true],
    ["passkey_transport_hybrid", true],
    ["passkey_transport_usb", false],
  ] as const)
    expect(await database.selectFrom(table).select("passkey_id").execute()).toEqual(
      present ? [{ passkey_id: added.passkeyId }] : [],
    );
  expect(await database.selectFrom("required_authentication_method").select("id").execute()).toEqual([]);
});

test("a passkey without PRF still signs in; one may be Required", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const added = await register(ana.accountId, createTestPasskey(), { prf: { enabled: false } }, { required: true });
  expect(added).toMatchObject({ added: true, prf: false });
  if (!added.added) throw new Error("not added");
  expect(await database.selectFrom("passkey_prf").select("id").execute()).toEqual([]);
  expect(
    await database.selectFrom("required_authentication_method").select("authentication_method_id").execute(),
  ).toEqual([{ authentication_method_id: added.authenticationMethodId }]);
  expect(await register(ana.accountId)).toMatchObject({ added: true, prf: false });
});

test("a challenge works once, for its own account, within 5 minutes", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana");
  const bea = await createTestAccount(test_.server.database, "Bea");
  const { challenge } = await startPasskeyRegistration(test_.server, {
    accountId: ana.accountId,
    relyingParty,
    now: 0,
  });
  expect(await register(bea.accountId, undefined, {}, { challenge })).toEqual({ added: false, reason: "challenge" });
  const again = await startPasskeyRegistration(test_.server, { accountId: ana.accountId, relyingParty, now: 0 });
  expect(await register(ana.accountId, undefined, {}, { challenge: again.challenge })).toMatchObject({ added: true });
  expect(await register(ana.accountId, undefined, {}, { challenge: again.challenge })).toEqual({
    added: false,
    reason: "challenge",
  });
  expect(await register(ana.accountId, undefined, {}, { now: 300_000 })).toEqual({ added: false, reason: "challenge" });
});

test("refuses an answer from another origin or relying party, without user verification, or malformed", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana");
  for (const options of [
    { origin: "https://evil.example.org" },
    { relyingPartyIdentifier: "evil.example.org" },
    { userVerified: false },
    { prf: { results: { first: "c2VjcmV0" } } },
  ])
    expect(await register(ana.accountId, createTestPasskey(), options)).toEqual({ added: false, reason: "invalid" });
  expect(
    await completePasskeyRegistration(test_.server, {
      accountId: ana.accountId,
      relyingParty,
      response: { id: "nothing" },
    }),
  ).toEqual({ added: false, reason: "invalid" });
  const passkey = createTestPasskey();
  const { challenge } = await startPasskeyRegistration(test_.server, {
    accountId: ana.accountId,
    relyingParty,
    now: 0,
  });
  const response = passkey.register(challenge);
  const data = {
    ...response,
    response: { ...response.response, clientDataJSON: Buffer.from("{}").toString("base64url") },
  };
  expect(
    await completePasskeyRegistration(test_.server, { accountId: ana.accountId, relyingParty, response: data }),
  ).toEqual({
    added: false,
    reason: "challenge",
  });
  expect(await test_.server.database.selectFrom("passkey").select("id").execute()).toEqual([]);
});

test("a credential is registered once, whoever registers it", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana");
  const bea = await createTestAccount(test_.server.database, "Bea");
  const passkey = createTestPasskey();
  expect(await register(ana.accountId, passkey)).toMatchObject({ added: true });
  expect(await register(ana.accountId, passkey)).toEqual({ added: false, reason: "known" });
  expect(await register(bea.accountId, passkey)).toEqual({ added: false, reason: "known" });
  expect(await test_.server.database.selectFrom("authentication_method").select("id").execute()).toHaveLength(3);
});

test("any other failure while storing is thrown, not taken for a known credential", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana");
  const { challenge } = await startPasskeyRegistration(test_.server, {
    accountId: ana.accountId,
    relyingParty,
    now: 0,
  });
  await test_.server.database.transaction().execute(async (transaction) => {
    vi.spyOn(transaction, "insertInto").mockImplementationOnce(() => {
      throw new Error("the database is down");
    });
    await expect(
      completePasskeyRegistration(
        { ...test_.server, database: transaction },
        { accountId: ana.accountId, relyingParty, response: createTestPasskey().register(challenge), now: 1_000 },
      ),
    ).rejects.toThrow("the database is down");
  });
});

test("works inside a caller's transaction, recording its acting Application Account, and alone", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const hosting = await createTestApplication(database, ana.accountId, "account");
  await joinTestApplication(database, { accountId: ana.accountId, applicationId: hosting });
  const passkey = createTestPasskey();
  const { challenge } = await startPasskeyRegistration(test_.server, {
    accountId: ana.accountId,
    relyingParty,
    now: 0,
  });
  const { added, applicationAccountId } = await asActor(
    database,
    { accountId: ana.accountId, applicationId: hosting },
    async (transaction, applicationAccountId) => ({
      added: await completePasskeyRegistration(
        { ...test_.server, database: transaction },
        {
          accountId: ana.accountId,
          relyingParty,
          response: passkey.register(challenge, { prf: { enabled: true }, transports: ["internal"] }),
          required: true,
          now: 1_000,
        },
      ),
      applicationAccountId,
    }),
  );
  expect(added).toMatchObject({ added: true, prf: true });
  if (!added.added) throw new Error("not added");
  for (const table of [
    "device_authentication_method",
    "required_authentication_method",
    "passkey",
    "passkey_prf",
    "passkey_transport_internal",
  ] as const)
    expect(await database.selectFrom(table).select("created_by").execute()).toContainEqual({
      created_by: applicationAccountId,
    });
  expect(
    await database
      .selectFrom("authentication_method")
      .select("created_by")
      .where("id", "=", added.authenticationMethodId)
      .executeTakeFirstOrThrow(),
  ).toEqual({ created_by: applicationAccountId });
  expect(await register(ana.accountId)).toMatchObject({ added: true });
  // A passkey registered already is refused without ending the caller's transaction.
  const again = await asActor(database, { accountId: ana.accountId, applicationId: hosting }, async (transaction) => {
    const { challenge: next } = await startPasskeyRegistration(
      { ...test_.server, database: transaction },
      { accountId: ana.accountId, relyingParty, now: 0 },
    );
    const known = await completePasskeyRegistration(
      { ...test_.server, database: transaction },
      { accountId: ana.accountId, relyingParty, response: passkey.register(next), now: 1_000 },
    );
    return { known, count: await transaction.selectFrom("passkey").select("id").execute() };
  });
  expect(again).toEqual({ known: { added: false, reason: "known" }, count: [expect.anything(), expect.anything()] });
});
