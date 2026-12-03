import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { signIn } from "@sharadox/account-web-library/account-sign-in";
import { issueAuthorizationCode } from "@sharadox/account-web-library/authorization-code";
import { exchangeAuthorizationCode, refreshTokens } from "@sharadox/account-web-library/token-grant";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";

const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const ADDRESS = "https://platform.example.com/callback";
const DAY = 86_400_000;
const now = Date.parse("2026-12-03T12:00:00Z");
let memory: MemoryDatabase<AccountDatabase>;
let clientId: string;
let accountId: string;
let session: string;
beforeEach(async () => {
  memory = await createTestAccountDatabase();
  clientId = await createTestClient(memory.database);
  ({ accountId } = await createTestPerson(memory.database, "ana", now));
  session = (await signIn(memory.database, { accountId, now })).accountSessionId;
});
afterEach(() => memory.close());

const issue = () =>
  issueAuthorizationCode(memory.database, {
    clientId,
    accountId,
    sessionId: session,
    signedInAt: new Date(now - 1000),
    scope: ["openid", "platform.job.read"],
    redirectAddress: ADDRESS,
    codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    nonce: "n",
    now,
  });
const exchange = (code: string, change: Partial<Parameters<typeof exchangeAuthorizationCode>[1]> = {}) =>
  exchangeAuthorizationCode(memory.database, {
    clientId,
    code,
    redirectAddress: ADDRESS,
    codeVerifier: VERIFIER,
    now: now + 1000,
    ...change,
  });
const started = async () => {
  const result = await exchange((await issue()).code);
  if (!result.granted) throw new Error("not granted");
  return result;
};
const refused = { granted: false, error: "invalid_grant" };
const revoked = async () =>
  (await memory.database.selectFrom("client_grant").select("revoked_at").executeTakeFirstOrThrow()).revoked_at !== null;

test("exchanges a code once for a 10-minute access token and a refresh token", async () => {
  const result = await started();
  expect(result).toEqual({
    granted: true,
    grantId: expect.any(String),
    accountId,
    sessionId: session,
    signedInAt: new Date(now - 1000),
    nonce: "n",
    scope: ["openid", "platform.job.read"],
    accessToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    refreshToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    expiresInSeconds: 600,
  });
});

test("stores only hashes", async () => {
  const { code } = await issue();
  const result = await exchange(code);
  if (!result.granted) throw new Error("not granted");
  const stored = JSON.stringify([
    await memory.database.selectFrom("authorization_code").selectAll().execute(),
    await memory.database.selectFrom("access_token").selectAll().execute(),
    await memory.database.selectFrom("refresh_token").selectAll().execute(),
  ]);
  for (const secret of [code, result.accessToken, result.refreshToken]) expect(stored).not.toContain(secret);
});

test("a code used twice is refused, and takes back what the first use gave", async () => {
  const { code } = await issue();
  const first = await exchange(code);
  expect(await exchange(code)).toEqual(refused);
  expect(await revoked()).toBe(true);
  if (!first.granted) throw new Error("not granted");
  expect(
    await refreshTokens(memory.database, { clientId, refreshToken: first.refreshToken!, now: now + 2000 }),
  ).toEqual(refused);
});

test("refuses a code that is unknown, late, or another client's, address's or verifier's", async () => {
  expect(await exchange("unknown")).toEqual(refused);
  for (const change of [
    { now: now + 60_000 },
    { clientId: "0198f5a2-7a4c-7000-8000-0000000000bb" },
    { redirectAddress: `${ADDRESS}/` },
    { codeVerifier: "a".repeat(43) },
  ])
    expect(await exchange((await issue()).code, change)).toEqual(refused);
});

test("a wrong try leaves the code for its own client", async () => {
  const { code } = await issue();
  await exchange(code, { clientId: "0198f5a2-7a4c-7000-8000-0000000000bb" });
  expect((await exchange(code)).granted).toBe(true);
});

test("a code whose grant was revoked is refused", async () => {
  const { code } = await issue();
  await memory.database
    .updateTable("client_grant")
    .set({ revoked_at: new Date(now) })
    .execute();
  expect(await exchange(code)).toEqual(refused);
});

test("refreshing gives new tokens, the same scope, and no nonce", async () => {
  const first = await started();
  const second = await refreshTokens(memory.database, { clientId, refreshToken: first.refreshToken!, now: now + 2000 });
  expect(second).toMatchObject({ granted: true, accountId, scope: first.scope, nonce: null, grantId: first.grantId });
  if (!second.granted) throw new Error("not granted");
  expect(second.refreshToken).not.toBe(first.refreshToken);
  expect(second.accessToken).not.toBe(first.accessToken);
});

test("a refresh token used twice is theft: the whole chain is revoked", async () => {
  const first = await started();
  const second = await refreshTokens(memory.database, { clientId, refreshToken: first.refreshToken!, now: now + 2000 });
  if (!second.granted) throw new Error("not granted");
  expect(
    await refreshTokens(memory.database, { clientId, refreshToken: first.refreshToken!, now: now + 3000 }),
  ).toEqual(refused);
  expect(await revoked()).toBe(true);
  expect(
    await refreshTokens(memory.database, { clientId, refreshToken: second.refreshToken!, now: now + 4000 }),
  ).toEqual(refused);
  expect(await memory.database.selectFrom("access_token").select("id").execute()).toEqual([]);
  const actions = (await memory.database.selectFrom("audit_event").select("action").execute()).map((row) => row.action);
  expect(actions).toContain("grant.revoked");
});

test("refuses a refresh token that is unknown, old or another client's, without revoking anything", async () => {
  const { refreshToken } = await started();
  for (const change of [
    { refreshToken: "unknown" },
    { now: now + 31 * DAY },
    { clientId: "0198f5a2-7a4c-7000-8000-0000000000bb" },
  ])
    expect(
      await refreshTokens(memory.database, { clientId, refreshToken: refreshToken!, now: now + 2000, ...change }),
    ).toEqual(refused);
  expect(await revoked()).toBe(false);
});

test("times are now when not given", async () => {
  const { code } = await issueAuthorizationCode(memory.database, {
    clientId,
    accountId,
    sessionId: null,
    signedInAt: null,
    scope: ["openid", "offline_access"],
    redirectAddress: ADDRESS,
    codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    nonce: null,
  });
  const result = await exchangeAuthorizationCode(memory.database, {
    clientId,
    code,
    redirectAddress: ADDRESS,
    codeVerifier: VERIFIER,
  });
  if (!result.granted) throw new Error("not granted");
  expect((await refreshTokens(memory.database, { clientId, refreshToken: result.refreshToken! })).granted).toBe(true);
});

test("no code for a session that already ended", async () => {
  await memory.database.deleteFrom("account_session").execute();
  await expect(issue()).rejects.toThrow("no session");
});

test("no code for another account's session", async () => {
  const { accountId: other } = await createTestPerson(memory.database, "rui", now);
  session = (await signIn(memory.database, { accountId: other, now })).accountSessionId;
  await expect(issue()).rejects.toThrow("no session");
});

test("exchanging a code remembers the client to tell at sign-out, once per session", async () => {
  await started();
  await started();
  expect(
    await memory.database.selectFrom("logout_target").select(["client_id", "account_id", "session_id"]).execute(),
  ).toEqual([{ client_id: clientId, account_id: accountId, session_id: session }]);
});

test("a client that doesn't listen, or outlives the session, isn't remembered", async () => {
  await memory.database.deleteFrom("client_address").where("kind", "=", "back-channel-logout").execute();
  await started();
  expect(await memory.database.selectFrom("logout_target").select("id").execute()).toEqual([]);
});

test("access that outlives the sign-in is renewable only when the person allowed keeping it", async () => {
  const outside = async (scope: string[]) => {
    const { code } = await issueAuthorizationCode(memory.database, {
      clientId,
      accountId,
      sessionId: null,
      signedInAt: new Date(now),
      scope,
      redirectAddress: ADDRESS,
      codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      nonce: null,
      now,
    });
    const result = await exchange(code);
    return result.granted ? result.refreshToken : "refused";
  };
  expect(await outside(["openid"])).toBeNull();
  expect(await outside(["openid", "offline_access"])).toEqual(expect.any(String));
});
