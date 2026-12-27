import { afterEach, beforeEach, expect, test } from "vitest";
import { requestAuthenticationCode } from "@sharadox/account-web-library/authentication-code-request";
import { proveAuthenticationMethod } from "@sharadox/account-web-library/authentication-prove";
import { startAuthentication } from "@sharadox/account-web-library/authentication-start";
import { decodeBase32 } from "@sharadox/account-web-library/base-32";
import {
  confirmAuthenticatorApplication,
  startAuthenticatorApplication,
} from "@sharadox/account-web-library/authenticator-application-set-up";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";
import { totpCode } from "@sharadox/account-web-library/totp";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { completeAuthentication } from "@sharadox/account-web-library/authentication-complete";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const start = async (identification: Parameters<typeof startAuthentication>[1]["identification"]) => {
  const result = await startAuthentication(test_.server, {
    identification,
    solution: await createTestSolution(test_.server, 0),
    now: 0,
  });
  if (result.status !== "started") throw new Error(result.reason);
  return result.view;
};
const send = async (ticket: string, reference: string, now = 0) => {
  const sent = await requestAuthenticationCode(test_.server, {
    ticket,
    reference,
    language: "en",
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  return sent.view;
};
const passkeyStart = async (now = 1_000) => {
  const result = await startAuthentication(test_.server, {
    identification: { type: "passkey" },
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });
  if (result.status !== "started") throw new Error(result.reason);
  return result.view;
};
const proveWith = async (ticket: string, reference: string, response: unknown, now = 1_000) =>
  proveAuthenticationMethod(test_.server, {
    ticket,
    reference,
    response,
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });
const prove = async (ticket: string, reference: string, code: string, now = 1_000) =>
  proveAuthenticationMethod(test_.server, {
    ticket,
    reference,
    code,
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });

test("an Email that identified an account, proven, continues to the account's Required methods", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const setup = await startAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    issuer: "Example",
    now: 0,
  });
  const secret = decodeBase32(setup.secret);
  await confirmAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    ticket: setup.ticket,
    code: totpCode(secret, 0),
    required: true,
    now: 0,
  });
  const view = await start({ type: "email", address: "ana@example.com" });
  const reference = view.methods[0]!.reference;
  const sentView = await send(view.ticket, reference);
  const wrong = test_.codes[0]!.code === "000000" ? "111111" : "000000";
  expect(await prove(sentView.ticket, reference, wrong)).toEqual({ status: "refused", reason: "incorrect" });
  const proven = await prove(sentView.ticket, reference, test_.codes[0]!.code);
  if (proven.status !== "proven") throw new Error(proven.reason);
  expect(proven.view).toMatchObject({ step: "methods", rule: "all" });
  expect(proven.view.methods.map(({ type, proven: done }) => [type, done]).sort()).toEqual([
    ["authenticator-application", false],
    ["email", true],
  ]);
  const device = proven.view.methods.find(({ type }) => type === "authenticator-application")!.reference;
  expect(await prove(proven.view.ticket, device, "000000", 60_000)).toEqual({ status: "refused", reason: "incorrect" });
  const complete = await prove(proven.view.ticket, device, totpCode(secret, 60_000), 60_000);
  if (complete.status !== "proven") throw new Error(complete.reason);
  expect(complete.view.step).toBe("complete");
});

test("an Email without an account, proven, asks to create one", async () => {
  const view = await start({ type: "email", address: "zed@example.com" });
  const reference = view.methods[0]!.reference;
  expect(await prove(view.ticket, reference, "123456")).toEqual({ status: "refused", reason: "none" });
  const sentView = await send(view.ticket, reference);
  const proven = await prove(sentView.ticket, reference, test_.codes[0]!.code);
  if (proven.status !== "proven") throw new Error(proven.reason);
  expect(proven.view).toMatchObject({ step: "create-account", methods: [{ proven: true }] });
});

test("an unknown Identifier's method never proves, and says so like a real one", async () => {
  await createTestAccount(test_.server.database, "ana");
  const view = await start({ type: "identifier", value: "nobody" });
  const reference = view.methods[0]!.reference;
  expect(await prove(view.ticket, reference, "123456")).toEqual({ status: "refused", reason: "none" });
  const sentView = await send(view.ticket, reference);
  for (let attempt = 0; attempt < 5; attempt += 1)
    expect(await prove(sentView.ticket, reference, "123456", 1_000)).toEqual({
      status: "refused",
      reason: "incorrect",
    });
  expect(await prove(sentView.ticket, reference, "123456", 1_000)).toEqual({ status: "refused", reason: "none" });
  expect(await prove(sentView.ticket, reference, "123456", 700_000)).toEqual({ status: "refused", reason: "none" });
});

test("by Identifier without Required methods: any one method proven completes", async () => {
  await createTestAccount(test_.server.database, "ana");
  const view = await start({ type: "identifier", value: "ana" });
  const reference = view.methods[0]!.reference;
  const sentView = await send(view.ticket, reference);
  const proven = await prove(sentView.ticket, reference, test_.codes[0]!.code);
  expect(proven).toMatchObject({ status: "proven", view: { step: "complete" } });
});

test("refuses a bad ticket, an unknown method, and too many codes typed from one place", async () => {
  await createTestAccount(test_.server.database, "ana");
  const view = await start({ type: "identifier", value: "ana" });
  expect(await prove("x", "y", "1")).toEqual({ status: "refused", reason: "ticket" });
  expect(await prove(view.ticket, "y", "1")).toEqual({ status: "refused", reason: "method" });
  expect(await prove(view.ticket, view.methods[0]!.reference, "123456")).toEqual({ status: "refused", reason: "none" });
  const sentView = await send(view.ticket, view.methods[0]!.reference);
  const wrong = test_.codes[0]!.code === "000000" ? "111111" : "000000";
  expect(await prove(sentView.ticket, view.methods[0]!.reference, wrong)).toEqual({
    status: "refused",
    reason: "incorrect",
  });
  test_.server.limits = { difficulty: 1, verificationsPerAddress: { capacity: 1, refillPerSecond: 1 / 60 } };
  await prove(view.ticket, view.methods[0]!.reference, "1", 0);
  expect(await prove(view.ticket, view.methods[0]!.reference, "1", 0)).toEqual({
    status: "refused",
    reason: "rate-limit",
    retryAfterSeconds: 60,
  });
});

test("refuses a missing, invalid or reused proof of work, for an Email's code and an Authenticator Application's", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const setup = await startAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    issuer: "Example",
    now: 0,
  });
  const secret = decodeBase32(setup.secret);
  await confirmAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    ticket: setup.ticket,
    code: totpCode(secret, 0),
    now: 0,
  });
  const view = await start({ type: "identifier", value: "ana" });
  const email = view.methods.find(({ type }) => type === "email")!.reference;
  const sentView = await send(view.ticket, email);
  const device = view.methods.find(({ type }) => type === "authenticator-application")!.reference;
  const solution = await createTestSolution(test_.server, 1_000);
  const proof = (reference: string, code: string, given: unknown) =>
    proveAuthenticationMethod(test_.server, {
      ticket: sentView.ticket,
      reference,
      code,
      clientAddress: "203.0.113.7",
      solution: given as never,
      now: 1_000,
    });
  expect(await proof(email, "abc", solution)).toEqual({ status: "refused", reason: "incorrect" });
  for (const given of [solution, undefined, { ...solution, nonce: "x" }]) {
    expect(await proof(email, test_.codes[0]!.code, given)).toEqual({ status: "refused", reason: "proof" });
    expect(await proof(device, totpCode(secret, 1_000), given)).toEqual({ status: "refused", reason: "proof" });
  }
  expect(await prove(sentView.ticket, device, totpCode(secret, 60_000), 60_000)).toMatchObject({ status: "proven" });
});

test("a passkey with no Identifier signs in its own account, and says which, with nothing else Required", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  await setUpAccountApplication(test_.server, { ownerAccountId: ana.accountId });
  const { passkey, authenticationMethodId } = await registerTestPasskey(test_.server, ana.accountId);
  const view = await passkeyStart();
  const reference = view.methods[0]!.reference;
  const proven = await proveWith(view.ticket, reference, passkey.authenticate(view.passkeyOptions!.challenge));
  if (proven.status !== "proven") throw new Error(proven.reason);
  expect(proven.accountId).toBe(ana.accountId);
  expect(proven.view).toMatchObject({ step: "complete", rule: "all" });
  expect(proven.view.methods).toEqual([
    expect.objectContaining({ type: "passkey", required: true, proven: true, hint: "" }),
  ]);
  const signedIn = await completeAuthentication(test_.server, {
    ticket: proven.view.ticket,
    solution: await createTestSolution(test_.server, 2_000),
    now: 2_000,
  });
  expect(signedIn).toMatchObject({ status: "signed-in", accountId: ana.accountId });
  expect(authenticationMethodId).toEqual(expect.any(String));
});

test("a passkey with no Identifier still needs the account's other Required methods", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const second = await findOrCreateEmailContact(test_.server.database, test_.server.keyring, "second@example.com");
  await linkContact(test_.server.database, { accountId: ana.accountId, contactId: second.contactId, required: true });
  const { passkey } = await registerTestPasskey(test_.server, ana.accountId);
  const view = await passkeyStart();
  const proven = await proveWith(
    view.ticket,
    view.methods[0]!.reference,
    passkey.authenticate(view.passkeyOptions!.challenge),
  );
  if (proven.status !== "proven") throw new Error(proven.reason);
  expect(proven.view).toMatchObject({ step: "methods", rule: "all" });
  expect(proven.view.methods.map(({ type, proven: done, hint }) => [type, done, hint])).toEqual([
    ["email", false, "s•••@e•••.com"],
    ["passkey", true, ""],
  ]);
});

test("a passkey refused, for any reason, reads alike: unknown, replayed, a code instead, another method's", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const { passkey } = await registerTestPasskey(test_.server, ana.accountId);
  const stranger = (await import("@sharadox/account-web-library/test-passkey")).createTestPasskey();
  const view = await passkeyStart();
  const reference = view.methods[0]!.reference;
  const challenge = view.passkeyOptions!.challenge;
  expect(await proveWith(view.ticket, reference, stranger.authenticate(challenge))).toEqual({
    status: "refused",
    reason: "incorrect",
  });
  expect(await proveWith(view.ticket, reference, passkey.authenticate(challenge))).toEqual({
    status: "refused",
    reason: "incorrect",
  });
  expect(await prove(view.ticket, reference, "123456")).toEqual({ status: "refused", reason: "incorrect" });
  const known = await start({ type: "identifier", value: "ana" });
  const email = known.methods.find(({ type }) => type === "email")!.reference;
  // An Email given a passkey's answer instead of its code proves nothing (no code is in force).
  expect(await proveWith(known.ticket, email, {})).toEqual({ status: "refused", reason: "none" });
  expect(
    await proveAuthenticationMethod(
      { ...test_.server, relyingParty: undefined },
      {
        ticket: view.ticket,
        reference,
        response: {},
        clientAddress: "203.0.113.7",
        solution: await createTestSolution(test_.server, 1_000),
        now: 1_000,
      },
    ),
  ).toEqual({ status: "refused", reason: "method" });
});
