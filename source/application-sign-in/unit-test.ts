import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { signIn } from "@sharadox/account-web-library/account-sign-in";
import { signOut } from "@sharadox/account-web-library/account-sign-out";
import {
  applicationAccess,
  finishApplicationSignIn,
  readLogoutToken,
  refreshApplication,
  startApplicationSignIn,
} from "@sharadox/account-web-library/application-sign-in";
import type { ApplicationConfiguration } from "@sharadox/account-web-library/application-sign-in/type";
import { issueAuthorizationCode } from "@sharadox/account-web-library/authorization-code";
import { readAuthorizationRequest } from "@sharadox/account-web-library/authorization-request";
import { deliverLogouts } from "@sharadox/account-web-library/logout-delivery";
import { answerIntrospection, answerKeys, answerToken } from "@sharadox/account-web-library/open-id-endpoint";
import { createSignedToken } from "@sharadox/account-web-library/signed-token";
import { currentSigningKey } from "@sharadox/account-web-library/signing-key";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";
import { createTestServerDatabase } from "@sharadox/account-web-library/test-server";

const issuer = "https://account.example.com";
const secret = "a secret for tests with 32 characters or more";
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
let memory: MemoryDatabase<AccountServerDatabase>;
let server: AccountServer;
let accountId: string;
let browser: { token: string; accountSessionId: string };
let configuration: ApplicationConfiguration;

/** The account site, answering in place of the network. */
const network = vi.fn<typeof fetch>(async (input, init) => {
  const request = new Request(input as string, init);
  const path = new URL(request.url).pathname;
  if (path === "/api/oauth/token") return answerToken(server, request, { issuer });
  if (path === "/api/oauth/introspection") return answerIntrospection(server, request, { issuer });
  return answerKeys(server);
});
beforeEach(async () => {
  memory = await createTestServerDatabase();
  server = { database: memory.database, channels: [], secret };
  await createTestClient(memory.database);
  await memory.database
    .updateTable("client")
    .set({ public_key: JSON.stringify(publicKey.export({ format: "jwk" })) })
    .execute();
  ({ accountId } = await createTestPerson(memory.database, "Ana"));
  browser = await signIn(memory.database, { accountId });
  configuration = {
    issuer,
    clientKey: "platform",
    privateKey,
    redirectAddress: "https://platform.example.com/callback",
    scope: ["openid", "profile", "platform.job.read"],
    send: network,
  };
  network.mockClear();
});
afterEach(() => memory.close());

/** What the account site does with the request, signed in: sends the person back with a code. */
const visit = async (address: string) => {
  const reading = await readAuthorizationRequest(memory.database, new URL(address).searchParams);
  if (!reading.valid) throw new Error(reading.error);
  const { client, ...request } = reading.request;
  const { code } = await issueAuthorizationCode(memory.database, {
    ...request,
    clientId: client.id,
    accountId,
    sessionId: browser.accountSessionId,
    signedInAt: new Date(),
  });
  return new URLSearchParams({ code, state: request.state!, iss: issuer });
};
const enter = async () => {
  const started = startApplicationSignIn(configuration, { returnPath: "/jobs?open=1" });
  const result = await finishApplicationSignIn(configuration, {
    fields: await visit(started.address),
    pending: started.pending,
  });
  if (!result.signedIn) throw new Error(result.reason);
  return result;
};

test("signs a person in from start to finish, and comes back to where they were", async () => {
  expect(await enter()).toEqual({
    signedIn: true,
    returnPath: "/jobs?open=1",
    session: {
      accountId,
      sessionId: browser.accountSessionId,
      name: "Ana",
      identifier: "Ana",
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      expiresAt: expect.any(Number),
    },
  });
});

test("every start is different, and may ask for something more", () => {
  const one = startApplicationSignIn(configuration, { returnPath: "/" });
  const two = startApplicationSignIn(configuration, { returnPath: "/", prompt: "none" });
  const fields = (address: string) => new URL(address).searchParams;
  for (const name of ["state", "nonce", "code_challenge"])
    expect(fields(one.address).get(name)).not.toBe(fields(two.address).get(name));
  expect(fields(one.address).has("prompt")).toBe(false);
  expect(fields(two.address).get("prompt")).toBe("none");
  expect(one.address.startsWith(`${issuer}/api/oauth/authorize?`)).toBe(true);
});

test("comes back only to its own pages", () => {
  for (const returnPath of ["https://evil.example.com/", "//evil.example.com", "/\\evil.example.com", "jobs", "/a\nb"])
    expect(startApplicationSignIn(configuration, { returnPath }).pending.returnPath).toBe("/");
});

test("refuses an answer that isn't to its own question, or from its own account site", async () => {
  const { address, pending } = startApplicationSignIn(configuration, { returnPath: "/" });
  const fields = await visit(address);
  const finish = (change: Record<string, string>, with_ = pending) =>
    finishApplicationSignIn(configuration, {
      fields: new URLSearchParams({ ...Object.fromEntries(fields), ...change }),
      pending: with_,
    });
  expect(await finish({ state: "other" })).toEqual({ signedIn: false, reason: "state" });
  expect(await finish({ iss: "https://evil.example.com" })).toEqual({ signedIn: false, reason: "issuer" });
  expect(await finish({}, { ...pending, startedAt: Date.now() - 3_600_001 })).toEqual({
    signedIn: false,
    reason: "state",
  });
  expect(network).not.toHaveBeenCalled();
  expect(await finish({ code: "other" })).toEqual({ signedIn: false, reason: "invalid_grant" });
  expect(await finish({}, { ...pending, nonce: "other" })).toEqual({ signedIn: false, reason: "token" });
});

test("passes on the account site's refusals, known ones only", async () => {
  const { pending } = startApplicationSignIn(configuration, { returnPath: "/" });
  const finish = (error: string) =>
    finishApplicationSignIn(configuration, {
      fields: new URLSearchParams({ error, state: pending.state, iss: issuer }),
      pending,
    });
  expect(await finish("login_required")).toEqual({ signedIn: false, reason: "login_required" });
  expect(await finish("<script>")).toEqual({ signedIn: false, reason: "refused" });
  expect(
    await finishApplicationSignIn(configuration, {
      fields: new URLSearchParams({ state: pending.state, iss: issuer }),
      pending,
    }),
  ).toEqual({ signedIn: false, reason: "refused" });
});

test("says when the account site can't be reached or makes no sense", async () => {
  const { address, pending } = startApplicationSignIn(configuration, { returnPath: "/" });
  const fields = await visit(address);
  const sends: (typeof fetch)[] = [
    async () => Promise.reject(new Error("unreachable")),
    async () => new Response("<html>", { status: 200 }),
    async () => Response.json({}),
    async () => new Response(null, { status: 503 }),
  ];
  for (const send of sends)
    expect(await finishApplicationSignIn({ ...configuration, send }, { fields, pending })).toEqual({
      signedIn: false,
      reason: "unavailable",
    });
});

test("says so when the account site stops answering halfway", async () => {
  const { address, pending } = startApplicationSignIn(configuration, { returnPath: "/" });
  const fields = await visit(address);
  const send: typeof fetch = async (input, init) =>
    String(input).endsWith("/keys") ? Promise.reject(new Error("unreachable")) : network(input, init);
  expect(await finishApplicationSignIn({ ...configuration, send }, { fields, pending })).toEqual({
    signedIn: false,
    reason: "unavailable",
  });
});

test("believes only an ID token meant for it, now, and signed by the account site", async () => {
  const { address, pending } = startApplicationSignIn(configuration, { returnPath: "/" });
  const fields = await visit(address);
  const seconds = Math.floor(Date.now() / 1000);
  const right = { iss: issuer, aud: "platform", sub: accountId, exp: seconds + 60, iat: seconds, nonce: pending.nonce };
  const key = await currentSigningKey(memory.database, { secret });
  const stranger = { keyId: key.keyId, privateKey };
  const finish = (claims: object, signing = key, type = "JWT") =>
    finishApplicationSignIn(
      {
        ...configuration,
        send: async (input, init) =>
          String(input).endsWith("/token")
            ? Response.json({
                access_token: "a",
                refresh_token: "r",
                expires_in: 600,
                id_token: createSignedToken({ ...right, ...claims }, { ...signing, type }),
              })
            : network(input, init),
      },
      { fields, pending },
    );
  expect((await finish({})).signedIn).toBe(true);
  const refused = { signedIn: false, reason: "token" };
  expect(await finish({}, stranger)).toEqual(refused);
  expect(await finish({}, key, "logout+jwt")).toEqual(refused);
  for (const claims of [
    { iss: "https://evil.example.com" },
    { aud: "shop" },
    { exp: seconds - 120 },
    { iat: seconds + 600 },
    { sub: undefined },
  ])
    expect(await finish(claims)).toEqual(refused);
});

test("refreshes, once per token", async () => {
  const { session } = await enter();
  const refreshed = await refreshApplication(configuration, session);
  expect(refreshed).toMatchObject({ refreshed: true, session: { accountId, name: "Ana" } });
  if (!refreshed.refreshed) throw new Error("not refreshed");
  expect(refreshed.session.refreshToken).not.toBe(session.refreshToken);
  expect(await refreshApplication(configuration, session)).toEqual({ refreshed: false, reason: "ended" });
  const send: typeof fetch = async () => Promise.reject(new Error("unreachable"));
  expect(await refreshApplication({ ...configuration, send }, session)).toEqual({
    refreshed: false,
    reason: "unavailable",
  });
});

test("asks what a token allows, every time", async () => {
  const { session } = await enter();
  expect(await applicationAccess(configuration, { token: session.accessToken })).toEqual({
    active: true,
    accountId,
    ownerId: null,
    clientKey: "platform",
    permissions: new Set(["platform.job.read"]),
  });
  expect(await applicationAccess(configuration, { token: session.accessToken, resource: "platform:x" })).toMatchObject({
    active: true,
  });
  await signOut(memory.database, { token: browser.token });
  expect(await applicationAccess(configuration, { token: session.accessToken })).toEqual({ active: false });
});

test("no answer about a token is never taken for a yes", async () => {
  for (const send of [
    async () => Promise.reject(new Error("unreachable")),
    async () => Response.json({ active: "yes" }),
    async () => Response.json({ active: true }),
    async () => new Response(null, { status: 401 }),
  ] as (typeof fetch)[])
    await expect(applicationAccess({ ...configuration, send }, { token: "t" })).rejects.toThrow("account site");
});

test("an agent's access names its owner and no client", async () => {
  const send: typeof fetch = async () =>
    Response.json({ active: true, sub: "agent", owner: accountId, permissions: [] });
  expect(await applicationAccess({ ...configuration, send }, { token: "t" })).toEqual({
    active: true,
    accountId: "agent",
    ownerId: accountId,
    clientKey: null,
    permissions: new Set(),
  });
});

test("reads the account site's word that a session ended, and only that", async () => {
  await enter();
  await signOut(memory.database, { token: browser.token });
  let sent = "";
  await deliverLogouts(memory.database, {
    secret,
    issuer,
    send: async (_, init) => {
      sent = (init!.body as URLSearchParams).get("logout_token")!;
      return new Response();
    },
  });
  expect(await readLogoutToken(configuration, sent)).toEqual({ accountId, sessionId: browser.accountSessionId });
  expect(await readLogoutToken({ ...configuration, clientKey: "shop" }, sent)).toBeUndefined();
  expect(await readLogoutToken(configuration, "nothing")).toBeUndefined();
  const key = await currentSigningKey(memory.database, { secret });
  const seconds = Math.floor(Date.now() / 1000);
  const events = { "http://schemas.openid.net/event/backchannel-logout": {} };
  const right = { iss: issuer, aud: "platform", sub: accountId, sid: "s", iat: seconds, exp: seconds + 60, events };
  const read = (claims: object, type = "logout+jwt") =>
    readLogoutToken(configuration, createSignedToken({ ...right, ...claims }, { ...key, type }));
  expect(await read({})).toEqual({ accountId, sessionId: "s" });
  expect(await read({}, "JWT")).toBeUndefined();
  for (const claims of [{ nonce: "n" }, { events: {} }, { sid: undefined }, { exp: seconds - 120 }])
    expect(await read(claims)).toBeUndefined();
});

test("uses the real fetch when not given another, following no redirect, and not for long", async () => {
  vi.stubGlobal("fetch", network);
  const plain = { ...configuration };
  delete plain.send;
  const { address, pending } = startApplicationSignIn(plain, { returnPath: "/" });
  expect((await finishApplicationSignIn(plain, { fields: await visit(address), pending })).signedIn).toBe(true);
  expect(network.mock.calls[0]![1]).toMatchObject({ redirect: "error", signal: expect.any(AbortSignal) });
  vi.unstubAllGlobals();
});
