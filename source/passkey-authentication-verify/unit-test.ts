import { afterEach, beforeEach, expect, test } from "vitest";
import { startPasskeyAuthentication } from "@sharadox/account-web-library/passkey-authentication-start";
import { verifyPasskeyAuthentication } from "@sharadox/account-web-library/passkey-authentication-verify";
import { passkeyUserHandle, startPasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-start";
import { completePasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-complete";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestPasskey } from "@sharadox/account-web-library/test-passkey";
import type {
  TestPasskey,
  TestPasskeyAlgorithm,
  TestPasskeyOptions,
} from "@sharadox/account-web-library/test-passkey/type";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const relyingParty = { identifier: "example.com", name: "Example", origins: ["https://example.com"] };

/** A passkey registered for a new account. */
const registered = async (identifier: string, prf = true, algorithm: TestPasskeyAlgorithm = "es256") => {
  const account = await createTestAccount(test_.server.database, identifier);
  const passkey = createTestPasskey(algorithm);
  const { challenge } = await startPasskeyRegistration(test_.server, { accountId: account.accountId, relyingParty });
  const added = await completePasskeyRegistration(test_.server, {
    accountId: account.accountId,
    relyingParty,
    response: passkey.register(challenge, prf ? { prf: { enabled: true } } : {}),
  });
  if (!added.added) throw new Error("not added");
  return { ...account, ...added, passkey };
};

/** Signs in with the passkey: a fresh challenge, answered as `options` say. */
const signIn = async (passkey: TestPasskey, options: TestPasskeyOptions = {}, now = 1_000) => {
  const started = await startPasskeyAuthentication(test_.server, { relyingParty, clientAddress: "192.0.2.1", now: 0 });
  if (!started.started) throw new Error("not started");
  const response = passkey.authenticate(started.options.challenge, options);
  return { response, result: await verifyPasskeyAuthentication(test_.server, { relyingParty, response, now }) };
};

test("a valid assertion gives its account and Authentication Method, and moves the counter on", async () => {
  const ana = await registered("Ana");
  const bea = await registered("Bea", false);
  expect((await signIn(ana.passkey)).result).toEqual({
    verified: true,
    accountId: ana.accountId,
    authenticationMethodId: ana.authenticationMethodId,
    passkeyId: ana.passkeyId,
    prf: true,
  });
  expect((await signIn(ana.passkey)).result).toMatchObject({ verified: true });
  expect((await signIn(bea.passkey)).result).toMatchObject({ verified: true, accountId: bea.accountId, prf: false });
  const counts = await test_.server.database.selectFrom("passkey").select(["id", "sign_count"]).execute();
  expect(Object.fromEntries(counts.map(({ id, sign_count }) => [id, Number(sign_count)]))).toEqual({
    [ana.passkeyId]: 2,
    [bea.passkeyId]: 1,
  });
});

test("an assertion works once: its challenge is spent", async () => {
  const ana = await registered("Ana");
  const { response, result } = await signIn(ana.passkey);
  expect(result).toMatchObject({ verified: true });
  expect(await verifyPasskeyAuthentication(test_.server, { relyingParty, response, now: 1_000 })).toEqual({
    verified: false,
  });
});

test("refuses, saying nothing more, an unknown credential, a counter gone back, another origin or relying party", async () => {
  const ana = await registered("Ana");
  expect((await signIn(createTestPasskey())).result).toEqual({ verified: false });
  expect((await signIn(ana.passkey, { signCount: 5 })).result).toMatchObject({ verified: true });
  expect((await signIn(ana.passkey, { signCount: 5 })).result).toEqual({ verified: false });
  expect((await signIn(ana.passkey, { signCount: 3 })).result).toEqual({ verified: false });
  expect((await signIn(ana.passkey, { origin: "https://evil.example.org" })).result).toEqual({ verified: false });
  expect((await signIn(ana.passkey, { relyingPartyIdentifier: "evil.example.org" })).result).toEqual({
    verified: false,
  });
  expect((await signIn(ana.passkey, { userVerified: false })).result).toEqual({ verified: false });
  expect((await signIn(ana.passkey, { prf: { results: { first: "c2VjcmV0" } } })).result).toEqual({
    verified: false,
  });
  expect((await signIn(ana.passkey, { signCount: 6 })).result).toMatchObject({ verified: true });
  // Another authenticator's signature under Ana's credential.
  const started = await startPasskeyAuthentication(test_.server, { relyingParty, clientAddress: "192.0.2.1" });
  if (!started.started) throw new Error("not started");
  const forged = { ...createTestPasskey().authenticate(started.options.challenge, { signCount: 9 }) };
  const response = { ...forged, id: ana.passkey.credentialIdentifier, rawId: ana.passkey.credentialIdentifier };
  expect(await verifyPasskeyAuthentication(test_.server, { relyingParty, response })).toEqual({ verified: false });
});

test("a counter an authenticator doesn't keep (always 0) is accepted", async () => {
  const ana = await registered("Ana");
  expect((await signIn(ana.passkey, { signCount: 0 })).result).toMatchObject({ verified: true });
  expect((await signIn(ana.passkey, { signCount: 0 })).result).toMatchObject({ verified: true });
});

test("refuses a registration's challenge, an expired one, a malformed answer and a user handle of another account", async () => {
  const ana = await registered("Ana");
  const bea = await registered("Bea");
  const registration = await startPasskeyRegistration(test_.server, { accountId: ana.accountId, relyingParty });
  expect(
    await verifyPasskeyAuthentication(test_.server, {
      relyingParty,
      response: ana.passkey.authenticate(registration.challenge),
    }),
  ).toEqual({ verified: false });
  expect((await signIn(ana.passkey, {}, 300_000)).result).toEqual({ verified: false });
  expect(await verifyPasskeyAuthentication(test_.server, { relyingParty, response: "nothing" })).toEqual({
    verified: false,
  });
  const started = await startPasskeyAuthentication(test_.server, { relyingParty, clientAddress: "192.0.2.1" });
  if (!started.started) throw new Error("not started");
  const response = ana.passkey.authenticate(started.options.challenge);
  const handle = (accountId: string) => ({
    ...response,
    response: { ...response.response, userHandle: passkeyUserHandle(test_.server.secret, accountId) },
  });
  expect(await verifyPasskeyAuthentication(test_.server, { relyingParty, response: handle(bea.accountId) })).toEqual({
    verified: false,
  });
  const again = await startPasskeyAuthentication(test_.server, { relyingParty, clientAddress: "192.0.2.1" });
  if (!again.started) throw new Error("not started");
  const own = ana.passkey.authenticate(again.options.challenge);
  expect(
    await verifyPasskeyAuthentication(test_.server, {
      relyingParty,
      response: {
        ...own,
        response: { ...own.response, userHandle: passkeyUserHandle(test_.server.secret, ana.accountId) },
      },
    }),
  ).toMatchObject({ verified: true, accountId: ana.accountId });
  const noChallenge = {
    ...own,
    response: { ...own.response, clientDataJSON: Buffer.from("{}").toString("base64url") },
  };
  expect(await verifyPasskeyAuthentication(test_.server, { relyingParty, response: noChallenge })).toEqual({
    verified: false,
  });
});

test("post-quantum passkeys (ML-DSA-44, -65 and -87) register with PRF and sign in", async () => {
  for (const algorithm of ["ml-dsa-44", "ml-dsa-65", "ml-dsa-87"] as const) {
    const ana = await registered(`Ana-${algorithm}`, true, algorithm);
    expect(ana.prf).toBe(true);
    const { response, result } = await signIn(ana.passkey);
    expect(Buffer.from(response.response.signature, "base64url").length).toBe(
      { "ml-dsa-44": 2_420, "ml-dsa-65": 3_309, "ml-dsa-87": 4_627 }[algorithm],
    );
    expect(result).toEqual({
      verified: true,
      accountId: ana.accountId,
      authenticationMethodId: ana.authenticationMethodId,
      passkeyId: ana.passkeyId,
      prf: true,
    });
  }
});
