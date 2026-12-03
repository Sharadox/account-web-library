import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { deleteAccount } from "@sharadox/account-web-library/account-deletion";
import { endAccountSession } from "@sharadox/account-web-library/account-session-end";
import { revokeAccountSessions } from "@sharadox/account-web-library/account-session-revocation";
import { signIn } from "@sharadox/account-web-library/account-sign-in";
import { signOut } from "@sharadox/account-web-library/account-sign-out";
import { issueAuthorizationCode } from "@sharadox/account-web-library/authorization-code";
import { checkAccess } from "@sharadox/account-web-library/access-check";
import { deliverLogouts, pruneLogoutTargets } from "@sharadox/account-web-library/logout-delivery";
import { createMemoryPictureStorage } from "@sharadox/account-web-library/memory-picture-storage";
import { pruneSessions } from "@sharadox/account-web-library/session-prune";
import { readSignedToken } from "@sharadox/account-web-library/signed-token";
import { publicSigningKeys } from "@sharadox/account-web-library/signing-key";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";
import { exchangeAuthorizationCode, refreshTokens } from "@sharadox/account-web-library/token-grant";

const DAY = 86_400_000;
const secret = "a secret for tests with 32 characters or more";
const issuer = "https://account.example.com";
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const ADDRESS = "https://platform.example.com/callback";
let now: number;
let memory: MemoryDatabase<AccountDatabase>;
let clientId: string;
let accountId: string;
beforeEach(async () => {
  now = Date.now();
  memory = await createTestAccountDatabase();
  clientId = await createTestClient(memory.database);
  ({ accountId } = await createTestPerson(memory.database, "ana", now));
});
afterEach(() => memory.close());

/** Signed in on a new browser, and through it on the platform. */
const enter = async (outlives = false) => {
  const { token, accountSessionId } = await signIn(memory.database, { accountId, now });
  const { code } = await issueAuthorizationCode(memory.database, {
    clientId,
    accountId,
    sessionId: outlives ? null : accountSessionId,
    signedInAt: new Date(now),
    scope: ["openid"],
    redirectAddress: ADDRESS,
    codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    nonce: null,
    now,
  });
  const granted = await exchangeAuthorizationCode(memory.database, {
    clientId,
    code,
    redirectAddress: ADDRESS,
    codeVerifier: VERIFIER,
    now,
  });
  if (!granted.granted) throw new Error("not granted");
  return { ...granted, token, sessionId: accountSessionId };
};
const answer = (status = 200) => vi.fn<typeof fetch>(async () => new Response(null, { status }));
const deliver = (send: typeof fetch, at = now) => deliverLogouts(memory.database, { secret, issuer, send, now: at });

test.each([
  [
    "signing out here",
    (e: Awaited<ReturnType<typeof enter>>) => signOut(memory.database, { token: e.token, accountId }),
  ],
  ["signing out everyone here", (e: Awaited<ReturnType<typeof enter>>) => signOut(memory.database, { token: e.token })],
  [
    "ending a device",
    (e: Awaited<ReturnType<typeof enter>>) =>
      endAccountSession(memory.database, { accountId, accountSessionId: e.sessionId }),
  ],
  ["revoking every session", () => revokeAccountSessions(memory.database, { accountId })],
  [
    "signing in again",
    (e: Awaited<ReturnType<typeof enter>>) => signIn(memory.database, { accountId, token: e.token }),
  ],
  ["the nightly clean-up", () => pruneSessions(memory.database, { now: now + 31 * DAY })],
  [
    "deleting the account",
    () => deleteAccount(memory.database, createMemoryPictureStorage(), { accountId, ledgerPepper: secret }),
  ],
])("%s ends the application's access and tells it", async (_, end) => {
  const entered = await enter();
  await end(entered);
  expect(await checkAccess(memory.database, { token: entered.accessToken, application: "platform", now })).toEqual({
    active: false,
  });
  expect(await refreshTokens(memory.database, { clientId, refreshToken: entered.refreshToken!, now })).toMatchObject({
    granted: false,
  });
  const send = answer();
  expect(await deliver(send)).toEqual({ sent: 1, failed: 0 });
  expect(send).toHaveBeenCalledTimes(1);
});

test("other sessions, and access that outlives its session, go on", async () => {
  const one = await enter();
  const two = await enter();
  const agent = await enter(true);
  await signOut(memory.database, { token: one.token });
  await signOut(memory.database, { token: agent.token });
  for (const { accessToken } of [two, agent])
    expect((await checkAccess(memory.database, { token: accessToken, application: "platform", now })).active).toBe(
      true,
    );
  expect(await deliver(answer())).toEqual({ sent: 1, failed: 0 });
});

test("nothing is sent while signed in, or twice", async () => {
  const { token } = await enter();
  const send = answer();
  expect(await deliver(send)).toEqual({ sent: 0, failed: 0 });
  await signOut(memory.database, { token });
  await deliver(send);
  expect(await deliver(send)).toEqual({ sent: 0, failed: 0 });
  expect(send).toHaveBeenCalledTimes(1);
});

test("the message is a signed logout token, sent as a form, following no redirect", async () => {
  const { token, sessionId } = await enter();
  await signOut(memory.database, { token });
  const send = answer();
  await deliver(send);
  const [address, request] = send.mock.calls[0]!;
  expect(address).toBe("https://platform.example.com/api/logout");
  expect(request).toMatchObject({ method: "POST", redirect: "error", signal: expect.any(AbortSignal) });
  const sent = (request!.body as URLSearchParams).get("logout_token")!;
  const { keys } = await publicSigningKeys(memory.database, { now });
  const read = readSignedToken(sent, (keyId) => keys.find(({ kid }) => kid === keyId));
  expect(read?.header.typ).toBe("logout+jwt");
  const seconds = Math.floor(now / 1000);
  expect(read?.claims).toEqual({
    iss: issuer,
    aud: "platform",
    sub: accountId,
    sid: sessionId,
    iat: seconds,
    exp: seconds + 120,
    jti: expect.any(String),
    events: { "http://schemas.openid.net/event/backchannel-logout": {} },
  });
});

test("a message that fails is tried again later, at most 8 times", async () => {
  const { token } = await enter();
  await signOut(memory.database, { token });
  expect(await deliver(answer(500))).toEqual({ sent: 0, failed: 1 });
  const broken = vi.fn<typeof fetch>(async () => Promise.reject(new Error("unreachable")));
  for (let attempt = 2; attempt <= 8; attempt += 1) expect(await deliver(broken)).toEqual({ sent: 0, failed: 1 });
  expect(await deliver(answer())).toEqual({ sent: 0, failed: 0 });
});

test("a client that stopped listening is left alone", async () => {
  const { token } = await enter();
  await signOut(memory.database, { token });
  await memory.database.deleteFrom("client_address").where("kind", "=", "back-channel-logout").execute();
  expect(await deliver(answer())).toEqual({ sent: 0, failed: 0 });
});

test("uses the real fetch and time when not given others", async () => {
  const { token } = await enter();
  await signOut(memory.database, { token });
  const send = answer();
  vi.stubGlobal("fetch", send);
  expect(await deliverLogouts(memory.database, { secret, issuer })).toEqual({ sent: 1, failed: 0 });
  vi.unstubAllGlobals();
});

test("forgets messages sent, or a week old, never those of sessions still going", async () => {
  await enter();
  const { token } = await enter();
  await signOut(memory.database, { token });
  expect(await pruneLogoutTargets(memory.database, { now })).toBe(0);
  expect(await pruneLogoutTargets(memory.database, { now: now + 8 * DAY })).toBe(1);
  const third = await enter();
  await signOut(memory.database, { token: third.token });
  await deliver(answer());
  expect(await pruneLogoutTargets(memory.database)).toBe(1);
  expect(await memory.database.selectFrom("logout_target").select("id").execute()).toHaveLength(1);
});
