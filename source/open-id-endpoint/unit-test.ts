import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, expect, test } from "vitest";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { signIn } from "@sharadox/account-web-library/account-sign-in";
import { issueAuthorizationCode } from "@sharadox/account-web-library/authorization-code";
import {
  answerDiscovery,
  answerIntrospection,
  answerKeys,
  answerRevocation,
  answerToken,
  answerUserInformation,
} from "@sharadox/account-web-library/open-id-endpoint";
import { createSignedToken, readSignedToken } from "@sharadox/account-web-library/signed-token";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";
import { createTestServerDatabase } from "@sharadox/account-web-library/test-server";

const issuer = "https://account.example.com";
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const ADDRESS = "https://platform.example.com/callback";
const TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
let memory: MemoryDatabase<AccountServerDatabase>;
let server: AccountServer;
let clientId: string;
let accountId: string;
beforeEach(async () => {
  memory = await createTestServerDatabase();
  server = { database: memory.database, channels: [], secret: "a secret for tests with 32 characters or more" };
  clientId = await createTestClient(memory.database);
  ({ accountId } = await createTestPerson(memory.database, "Ana"));
});
afterEach(() => memory.close());

const post = (path: string, fields: Record<string, string> | string, headers: Record<string, string> = {}) =>
  new Request(`${issuer}${path}`, {
    method: "POST",
    headers: { "x-forwarded-for": "203.0.113.1", ...headers },
    body: typeof fields === "string" ? fields : new URLSearchParams(fields),
  });
const token = (fields: Record<string, string>) => answerToken(server, post("/api/oauth/token", fields), { issuer });
const withKey = () =>
  memory.database
    .updateTable("client")
    .set({ public_key: JSON.stringify(publicKey.export({ format: "jwk" })) })
    .execute();
const proof = () => ({
  client_assertion_type: TYPE,
  client_assertion: createSignedToken(
    { iss: "platform", sub: "platform", aud: issuer, exp: Math.floor(Date.now() / 1000) + 60, jti: uuidVersion7() },
    { privateKey, keyId: "any", type: "JWT" },
  ),
});
const code = async (scope = ["openid", "profile", "platform.job.read", "offline_access"]) => {
  const { accountSessionId } = await signIn(memory.database, { accountId });
  return (
    await issueAuthorizationCode(memory.database, {
      clientId,
      accountId,
      sessionId: accountSessionId,
      signedInAt: new Date(),
      scope,
      redirectAddress: ADDRESS,
      codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      nonce: "n",
    })
  ).code;
};
const exchange = async (scope?: string[]) => {
  const response = await token({
    grant_type: "authorization_code",
    client_id: "platform",
    code: await code(scope),
    redirect_uri: ADDRESS,
    code_verifier: VERIFIER,
  });
  return (await response.json()) as Record<string, string>;
};
const refusal = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];

test("discovery names every address and what is supported", async () => {
  const response = answerDiscovery({ issuer });
  expect(await response.json()).toEqual({
    issuer,
    authorization_endpoint: `${issuer}/api/oauth/authorize`,
    token_endpoint: `${issuer}/api/oauth/token`,
    userinfo_endpoint: `${issuer}/api/oauth/user-information`,
    jwks_uri: `${issuer}/api/oauth/keys`,
    introspection_endpoint: `${issuer}/api/oauth/introspection`,
    revocation_endpoint: `${issuer}/api/oauth/revocation`,
    end_session_endpoint: `${issuer}/api/oauth/sign-out`,
    scopes_supported: ["openid", "profile", "email", "offline_access"],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["ES256"],
    token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
    token_endpoint_auth_signing_alg_values_supported: ["ES256"],
    introspection_endpoint_auth_methods_supported: ["private_key_jwt"],
    introspection_endpoint_auth_signing_alg_values_supported: ["ES256"],
    code_challenge_methods_supported: ["S256"],
    prompt_values_supported: ["none", "login", "consent", "select_account"],
    authorization_response_iss_parameter_supported: true,
    backchannel_logout_supported: true,
    backchannel_logout_session_supported: true,
  });
});

test("exchanges a code; the ID token is signed with the published keys; nothing is cached", async () => {
  const response = await token({
    grant_type: "authorization_code",
    client_id: "platform",
    code: await code(),
    redirect_uri: ADDRESS,
    code_verifier: VERIFIER,
  });
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = (await response.json()) as Record<string, string>;
  expect(body).toEqual({
    token_type: "Bearer",
    access_token: expect.any(String),
    expires_in: 600,
    refresh_token: expect.any(String),
    scope: "openid profile platform.job.read offline_access",
    id_token: expect.any(String),
  });
  const { keys } = (await (await answerKeys(server)).json()) as { keys: (JsonWebKey & { kid: string })[] };
  expect(readSignedToken(body.id_token!, (keyId) => keys.find(({ kid }) => kid === keyId))?.claims).toMatchObject({
    iss: issuer,
    sub: accountId,
    aud: "platform",
    nonce: "n",
    name: "Ana",
  });
});

test("without openid there is no ID token", async () => {
  expect(await exchange(["platform.job.read"])).not.toHaveProperty("id_token");
});

test("refreshes", async () => {
  const first = await exchange();
  const response = await token({
    grant_type: "refresh_token",
    client_id: "platform",
    refresh_token: first.refresh_token!,
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ token_type: "Bearer", id_token: expect.any(String) });
});

test("refuses what it doesn't know, with the standard's errors", async () => {
  expect(await refusal(await token({ client_id: "nobody", grant_type: "refresh_token" }))).toEqual([
    401,
    "invalid_client",
  ]);
  expect(await refusal(await token({ client_id: "platform", grant_type: "password" }))).toEqual([
    400,
    "unsupported_grant_type",
  ]);
  expect(await refusal(await token({ client_id: "platform" }))).toEqual([400, "invalid_request"]);
  expect(await refusal(await token({ client_id: "platform", grant_type: "authorization_code" }))).toEqual([
    400,
    "invalid_request",
  ]);
  expect(await refusal(await token({ client_id: "platform", grant_type: "refresh_token" }))).toEqual([
    400,
    "invalid_request",
  ]);
  expect(
    await refusal(await token({ client_id: "platform", grant_type: "refresh_token", refresh_token: "x" })),
  ).toEqual([400, "invalid_grant"]);
});

test("refuses anything but a small form", async () => {
  const json = post("/api/oauth/token", "{}", { "content-type": "application/json" });
  expect(await refusal(await answerToken(server, json, { issuer }))).toEqual([400, "invalid_request"]);
  const bare = new Request(`${issuer}/api/oauth/token`, { method: "POST" });
  expect(await refusal(await answerToken(server, bare, { issuer }))).toEqual([400, "invalid_request"]);
  expect(await refusal(await token({ client_id: "platform", code: "c".repeat(20_000) }))).toEqual([
    400,
    "invalid_request",
  ]);
  const form = { "content-type": "application/x-www-form-urlencoded", "content-length": "999999" };
  expect(await refusal(await answerToken(server, post("/api/oauth/token", "a=b", form), { issuer }))).toEqual([
    400,
    "invalid_request",
  ]);
});

test("too many requests from one place wait", async () => {
  server = { ...server, limits: { clientRequestsPerAddress: { capacity: 1, refillPerSecond: 0.1 } } };
  await token({ client_id: "platform" });
  const response = await token({ client_id: "platform" });
  expect(response.status).toBe(429);
  expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
});

test("tells an access token's own holder about the account", async () => {
  const { access_token: access } = await exchange();
  const ask = (authorization?: string) =>
    answerUserInformation(
      server,
      new Request(`${issuer}/api/oauth/user-information`, { headers: authorization ? { authorization } : {} }),
    );
  const response = await ask(`Bearer ${access}`);
  expect(await response.json()).toEqual({ sub: accountId, name: "Ana", preferred_username: "Ana" });
  for (const bad of [undefined, "Bearer nothing", `Basic ${access}`]) {
    const refused = await ask(bad);
    expect(refused.status).toBe(401);
    expect(refused.headers.get("www-authenticate")).toContain("Bearer");
  }
  const { access_token: narrow } = await exchange(["platform.job.read"]);
  expect((await ask(`Bearer ${narrow}`)).status).toBe(403);
});

const introspect = (fields: Record<string, string>) =>
  answerIntrospection(server, post("/api/oauth/introspection", fields), { issuer });

test("tells an application that proved itself what a token allows there", async () => {
  const { access_token: access } = await exchange();
  await withKey();
  expect(await (await introspect({ token: access!, ...proof() })).json()).toEqual({
    active: true,
    token_type: "Bearer",
    iss: issuer,
    sub: accountId,
    client_id: "platform",
    scope: "openid profile platform.job.read offline_access",
    exp: expect.any(Number),
    permissions: ["platform.job.read"],
  });
  expect(await (await introspect({ token: "nothing", ...proof() })).json()).toEqual({ active: false });
  expect(await refusal(await introspect(proof()))).toEqual([400, "invalid_request"]);
  expect(await (await introspect({ token: access!, resource: "platform:project:1", ...proof() })).json()).toMatchObject(
    { active: true },
  );
});

/** An agent of the account's, with its key. */
const createAgent = async () => {
  const agentId = uuidVersion7();
  const keyId = uuidVersion7();
  await memory.database.transaction().execute(async (transaction) => {
    await transaction
      .insertInto("account")
      .values({ id: agentId, kind: "agent", name: "Robot", owner_id: accountId })
      .execute();
    await transaction
      .insertInto("identifier")
      .values({ id: uuidVersion7(), value: "robot", account_id: agentId })
      .execute();
  });
  await memory.database
    .insertInto("agent_key")
    .values({
      id: keyId,
      account_id: agentId,
      name: "Key",
      public_key: JSON.stringify(publicKey.export({ format: "jwk" })),
    })
    .execute();
  return { agentId, keyId };
};

test("names the agent's owner, and no client, for an agent acting alone", async () => {
  const { agentId } = await createAgent();
  const { access_token: access } = await exchange();
  await memory.database.updateTable("access_token").set({ grant_id: null, account_id: agentId }).execute();
  await withKey();
  const body = await (await introspect({ token: access!, ...proof() })).json();
  expect(body).toMatchObject({ sub: agentId, owner: accountId });
  expect(body).not.toHaveProperty("client_id");
});

test("an agent can't do what only applications may", async () => {
  const { agentId, keyId } = await createAgent();
  const asAgent = () => ({
    client_assertion_type: TYPE,
    client_assertion: createSignedToken(
      { iss: agentId, sub: agentId, aud: issuer, exp: Math.floor(Date.now() / 1000) + 60, jti: uuidVersion7() },
      { privateKey, keyId, type: "JWT" },
    ),
  });
  expect(await refusal(await token({ grant_type: "refresh_token", refresh_token: "x", ...asAgent() }))).toEqual([
    400,
    "unauthorized_client",
  ]);
  expect(await refusal(await introspect({ token: "x", ...asAgent() }))).toEqual([401, "invalid_client"]);
  expect(await refusal(await revoke({ token: "x", ...asAgent() }))).toEqual([400, "unauthorized_client"]);
});

test("never tells a client that is only named, or someone else's", async () => {
  const { access_token: access } = await exchange();
  expect(await refusal(await introspect({ token: access!, client_id: "platform" }))).toEqual([401, "invalid_client"]);
  await withKey();
  await memory.database.updateTable("client").set({ application_id: null, trusted: false }).execute();
  expect(await refusal(await introspect({ token: access!, ...proof() }))).toEqual([401, "invalid_client"]);
  expect(await refusal(await introspect({ token: access! }))).toEqual([401, "invalid_client"]);
});

const revoke = (fields: Record<string, string>) =>
  answerRevocation(server, post("/api/oauth/revocation", fields), { issuer });

test.each(["access_token", "refresh_token"])("a client gives back its %s, and the whole grant goes", async (kind) => {
  const tokens = await exchange();
  expect((await revoke({ client_id: "platform", token: tokens[kind]! })).status).toBe(200);
  const refreshed = await token({
    grant_type: "refresh_token",
    client_id: "platform",
    refresh_token: tokens.refresh_token!,
  });
  expect(await refusal(refreshed)).toEqual([400, "invalid_grant"]);
});

test("giving back an unknown token, or another client's, changes nothing and says nothing", async () => {
  const tokens = await exchange();
  await memory.database.insertInto("client").values({ id: uuidVersion7(), key: "other", name: "Other" }).execute();
  expect((await revoke({ client_id: "platform", token: "nothing" })).status).toBe(200);
  expect((await revoke({ client_id: "other", token: tokens.access_token! })).status).toBe(200);
  expect(
    (await token({ grant_type: "refresh_token", client_id: "platform", refresh_token: tokens.refresh_token! })).status,
  ).toBe(200);
  expect(await refusal(await revoke({ client_id: "platform" }))).toEqual([400, "invalid_request"]);
  expect(await refusal(await revoke({ client_id: "nobody", token: "x" }))).toEqual([401, "invalid_client"]);
});
