import { afterEach, beforeEach, expect, test } from "vitest";
import { serverApplicationId, setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { answerKeyRoute, KEY_ROUTE_PATHS } from "@sharadox/account-web-library/key-route-answer";
import { createApplicationSecret } from "@sharadox/account-web-library/application-secret";
import { handleApplicationTokenRequest } from "@sharadox/account-web-library/application-token-endpoint";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_KEY, TEST_ACCOUNT_SETUP, testSealed } from "@sharadox/account-web-library/test-account-key";
import { signInByEmail } from "@sharadox/account-web-library/test-authentication";
import { createTestPasskey, registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";

let test_: TestServer;
let ana: { accountId: string; token: string; accessId: string };
beforeEach(async () => {
  test_ = await createTestServer();
  // Accounts there before the setup get its Index Role, which permits every way.
  const owner = await createTestAccount(test_.server.database, "owner");
  await createTestAccount(test_.server.database, "ana");
  await createTestAccount(test_.server.database, "bea");
  await setUpAccountApplication(test_.server, { ownerAccountId: owner.accountId });
  ana = await signInByEmail(test_, "ana@example.com");
});
afterEach(() => test_.close());

const ORIGIN = "https://account.example.com";
const COOKIE_NAMES = { access: "__Secure-access", current: "__Secure-access-current" };

const call = async (
  path: string,
  body?: unknown,
  {
    token = ana.token,
    cookie,
    origin,
    method = "POST",
    query = "",
  }: { token?: string | null; cookie?: string; origin?: string; method?: string; query?: string } = {},
) => {
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (origin) headers.origin = origin;
  if (cookie) headers.cookie = `${COOKIE_NAMES.access}=${cookie}`;
  const request = new Request(`https://account.example.com/api/${path}${query}`, {
    method,
    headers,
    ...(method === "GET"
      ? {}
      : { body: body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body) }),
  });
  const response = await answerKeyRoute(request, {
    server: test_.server,
    path: path.split("/"),
    origins: [ORIGIN],
    cookieNames: COOKIE_NAMES,
    clientAddress: "192.0.2.1",
  });
  return {
    status: response.status,
    headers: response.headers,
    body: await response.json(),
  };
};

test("every route the sites mount, under /api", () => {
  expect(KEY_ROUTE_PATHS).toEqual([
    "passkey/registration/start",
    "passkey/registration/complete",
    "passkey/authentication/start",
    "passkey/authentication/complete",
    "passkey/delete",
    "account/key/create",
    "account/key/wrap/add",
    "account/key/wrap/delete",
    "account/key/recovery/set",
    "account/public-key/read",
    "access/key/set",
    // answerAccountKey's, the same handler every product mounts at /api/account/key/[...path].
    "account/key/read",
    "account/key/device-share/create",
    "account/key/device-share/read",
    "account/key/passkey/authentication/start",
    "account/key/passkey/authentication/verify",
  ]);
});

test("an unknown route, no Access, a cookie without its origin, and a body that isn't JSON are refused", async () => {
  expect(await call("account/key/nothing")).toMatchObject({
    status: 404,
    body: { status: "refused", reason: "route" },
  });
  const read = "account/public-key/read";
  expect(await call(read, undefined, { token: null })).toMatchObject({ status: 401, body: { reason: "access" } });
  expect(await call(read, undefined, { token: "nope" })).toMatchObject({ status: 401 });
  expect(await call(read, undefined, { token: null, cookie: ana.token })).toMatchObject({
    status: 403,
    body: { reason: "origin" },
  });
  expect(
    await call(read, undefined, { token: null, cookie: ana.token, origin: "https://elsewhere.example" }),
  ).toMatchObject({ status: 403 });
  const cookied = await call(read, undefined, { token: null, cookie: ana.token, origin: ORIGIN });
  expect(cookied).toMatchObject({ status: 200, body: { status: "done", result: { publicKey: null } } });
  expect(cookied.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  expect(cookied.headers.get("access-control-allow-credentials")).toBe("true");
  expect(cookied.headers.get("cache-control")).toBe("private, no-store");
  // A read through GET with the cookie and no Origin is the site's own page.
  expect(await call(read, undefined, { token: null, cookie: ana.token, method: "GET" })).toMatchObject({
    status: 200,
  });
  // The account's keys themselves go to answerAccountKey, with the account site's Application as the product's.
  expect(await call("account/key/read", undefined, { token: null, cookie: ana.token, method: "GET" })).toMatchObject({
    status: 200,
    body: { result: { accountId: ana.accountId, accessId: ana.accessId, key: null } },
  });
  expect(await call("account/key/read")).toMatchObject({ status: 405 });
  expect(await call("account/key/create", "{not json")).toMatchObject({ status: 400, body: { reason: "input" } });
  expect(await call("account/key/create", [])).toMatchObject({ status: 400, body: { reason: "input" } });
  expect(await call("account/key/create", undefined, { method: "GET" })).toMatchObject({ status: 404 });
});

test("passkeys: registration (after a recent Authentication), then delete", async () => {
  const started = await call("passkey/registration/start");
  expect(started).toMatchObject({
    status: 200,
    body: { status: "done", result: { options: { rp: { id: "example.com" } } } },
  });
  const passkey = createTestPasskey();
  const completed = await call("passkey/registration/complete", {
    response: passkey.register(started.body.result.options.challenge, { prf: { enabled: true } }),
  });
  expect(completed).toMatchObject({ status: 200, body: { result: { prf: true, passkeyId: expect.any(String) } } });
  expect(
    await call("passkey/registration/complete", {
      response: passkey.register(started.body.result.options.challenge),
    }),
  ).toMatchObject({ status: 422, body: { reason: "challenge" } });
  const again = await call("passkey/registration/start");
  expect(
    await call("passkey/registration/complete", { response: passkey.register(again.body.result.options.challenge) }),
  ).toMatchObject({ status: 422, body: { reason: "passkey-known" } });
  const other = await call("passkey/registration/start");
  expect(
    await call("passkey/registration/complete", {
      response: createTestPasskey().register(other.body.result.options.challenge, { origin: "https://evil.example" }),
    }),
  ).toMatchObject({ status: 422, body: { reason: "passkey-invalid" } });
  const { authenticationMethodId } = completed.body.result;
  expect(await call("passkey/delete", { authenticationMethodId })).toMatchObject({ status: 200 });
  expect(await call("passkey/delete", { authenticationMethodId })).toMatchObject({
    status: 422,
    body: { reason: "none" },
  });
  expect(await call("passkey/delete", {})).toMatchObject({ status: 400 });
  // Without a relying party, no passkey route works.
  const response = await answerKeyRoute(
    new Request("https://account.example.com/api/passkey/registration/start", {
      method: "POST",
      headers: { authorization: `Bearer ${ana.token}` },
    }),
    {
      server: { ...test_.server, relyingParty: undefined },
      path: ["passkey", "registration", "start"],
      origins: [],
      clientAddress: "192.0.2.1",
    },
  );
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ reason: "passkey" });
});

test("a way that needs a recent Authentication is refused without one", async () => {
  const stale = await createAccess(test_.server.database, {
    type: "human",
    accountId: ana.accountId,
    applicationId: await serverApplicationId(test_.server),
  });
  expect(await call("passkey/registration/start", undefined, { token: stale.token })).toMatchObject({
    status: 403,
    body: { reason: "authentication" },
  });
});

test("Sign In With a Passkey through the API: start, then the device's answer gives an Access token", async () => {
  const { passkey } = await registerTestPasskey(test_.server, ana.accountId);
  const started = await call(
    "passkey/authentication/start",
    { solution: await createTestSolution(test_.server) },
    { token: null },
  );
  expect(started).toMatchObject({
    status: 200,
    body: { result: { ticket: expect.any(String), reference: expect.any(String) } },
  });
  const { ticket, reference, options } = started.body.result;
  const done = await call(
    "passkey/authentication/complete",
    {
      ticket,
      reference,
      response: passkey.authenticate(options.challenge),
      solution: await createTestSolution(test_.server),
      completeSolution: await createTestSolution(test_.server),
    },
    { token: null },
  );
  expect(done).toMatchObject({
    status: 200,
    body: { result: { step: "complete", accountId: ana.accountId, token: expect.any(String), expiresAt: null } },
  });
  expect(
    await call("passkey/authentication/start", { solution: { challenge: {}, nonce: "x" } }, { token: null }),
  ).toMatchObject({ status: 422, body: { reason: "proof" } });
  expect(await call("passkey/authentication/complete", { ticket, reference }, { token: null })).toMatchObject({
    status: 400,
  });
  expect(
    await call(
      "passkey/authentication/complete",
      { ticket, reference, response: {}, solution: await createTestSolution(test_.server), completeSolution: {} },
      { token: null },
    ),
  ).toMatchObject({ status: 422, body: { reason: "incorrect" } });
});

test("a passkey sign-in that still needs other Required methods says so, and a refused completion says why", async () => {
  const { passkey } = await registerTestPasskey(test_.server, ana.accountId);
  const required = await test_.server.database
    .selectFrom("authentication_method")
    .select("id")
    .where("account_id", "=", ana.accountId)
    .orderBy("created_at")
    .executeTakeFirstOrThrow();
  await test_.server.database
    .insertInto("required_authentication_method")
    .values({ authentication_method_id: required.id })
    .execute();
  const begin = async () =>
    (await call("passkey/authentication/start", { solution: await createTestSolution(test_.server) }, { token: null }))
      .body.result;
  const first = await begin();
  const more = await call(
    "passkey/authentication/complete",
    {
      ticket: first.ticket,
      reference: first.reference,
      response: passkey.authenticate(first.options.challenge),
      solution: await createTestSolution(test_.server),
      completeSolution: await createTestSolution(test_.server),
    },
    { token: null },
  );
  expect(more).toMatchObject({ status: 200, body: { result: { step: "methods", ticket: expect.any(String) } } });
  expect(more.body.result.token).toBeUndefined();
  await test_.server.database.deleteFrom("required_authentication_method").execute();
  const second = await begin();
  expect(
    await call(
      "passkey/authentication/complete",
      {
        ticket: second.ticket,
        reference: second.reference,
        response: passkey.authenticate(second.options.challenge),
        solution: await createTestSolution(test_.server),
        completeSolution: { challenge: {}, nonce: "x" },
      },
      { token: null },
    ),
  ).toMatchObject({ status: 422, body: { reason: "proof" } });
});

test("the account's keys: create, read, wraps, a new recovery wrap, and public keys (its own, or another's)", async () => {
  const { passkeyId } = await registerTestPasskey(test_.server, ana.accountId);
  expect(await call("account/public-key/read")).toMatchObject({ body: { result: { publicKey: null } } });
  expect(await call("account/key/create", { ...TEST_ACCOUNT_SETUP })).toMatchObject({
    status: 200,
    body: { result: { generation: 1 } },
  });
  expect(await call("account/key/create", { ...TEST_ACCOUNT_SETUP })).toMatchObject({
    status: 422,
    body: { reason: "exists" },
  });
  expect(await call("account/key/create", { encryptionPublicKey: 1 })).toMatchObject({ status: 400 });
  const { salt, wrappedKey } = TEST_ACCOUNT_KEY;
  expect(await call("account/key/wrap/add", { passkeyId, salt, wrappedKey })).toMatchObject({ status: 200 });
  expect(await call("account/key/wrap/add", { passkeyId, salt: "x", wrappedKey })).toMatchObject({
    status: 422,
    body: { reason: "invalid" },
  });
  const keyRead = await call("account/key/read", undefined, { method: "GET" });
  expect(keyRead.body.result.key).toMatchObject({ generation: 1, passkeyWraps: [{ passkeyId, salt, wrappedKey }] });
  expect(await call("account/key/recovery/set", { wrappedKey: testSealed("recovery", 48, 8) })).toMatchObject({
    status: 200,
  });
  expect(await call("account/key/recovery/set", { wrappedKey: "x" })).toMatchObject({ status: 422 });
  expect(await call("account/key/wrap/delete", { passkeyId })).toMatchObject({ status: 200 });
  expect(await call("account/key/wrap/delete", { passkeyId })).toMatchObject({ status: 422, body: { reason: "none" } });
  expect(await call("account/public-key/read")).toMatchObject({
    body: {
      result: {
        publicKey: {
          accountId: ana.accountId,
          identifier: "ana",
          fingerprint: expect.stringMatching(/^([0-9A-F]{4} ){7}[0-9A-F]{4}$/),
          generation: 1,
          encryptionPublicKey: TEST_ACCOUNT_KEY.encryptionPublicKey,
          signingPublicKey: TEST_ACCOUNT_KEY.signingPublicKey,
        },
      },
    },
  });
  const bea = await signInByEmail(test_, "bea@example.com");
  expect(
    await call("account/public-key/read", undefined, {
      method: "GET",
      query: "?identifier=ana",
      token: bea.token,
    }),
  ).toMatchObject({ body: { result: { publicKey: { accountId: ana.accountId, identifier: "ana", generation: 1 } } } });
  // Or by account id (a UUID: anything else is refused), with the same answer.
  const byAccount = await call("account/public-key/read", undefined, {
    method: "GET",
    query: `?account=${ana.accountId}`,
    token: bea.token,
  });
  expect(byAccount).toMatchObject({ status: 200, body: { result: { publicKey: { accountId: ana.accountId } } } });
  expect(byAccount.body.result.publicKey).not.toHaveProperty("name");
  expect(
    await call("account/public-key/read", undefined, { method: "GET", query: "?account=nope", token: bea.token }),
  ).toMatchObject({ status: 400, body: { reason: "input" } });
  for (const body of [{ identifier: 4 }, { account: 4 }, { identifier: "ana", account: ana.accountId }])
    expect(await call("account/public-key/read", body, { token: bea.token })).toMatchObject({ status: 400 });
  expect(
    await call("account/public-key/read", undefined, {
      method: "GET",
      query: "?account=01a2b5ea-0000-7000-8000-000000000000",
      token: bea.token,
    }),
  ).toMatchObject({ status: 200, body: { result: { publicKey: null } } });
  // A product on the same branch resolves an Identifier to the account to share with, as a simple GET with the
  // browser's cookies: CORS for an origin on the list, refused for any other.
  const fromProduct = await call("account/public-key/read", undefined, {
    method: "GET",
    query: "?identifier=ANA",
    token: null,
    cookie: bea.token,
    origin: ORIGIN,
  });
  expect(fromProduct).toMatchObject({
    status: 200,
    body: { result: { publicKey: { accountId: ana.accountId, generation: 1 } } },
  });
  expect(fromProduct.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  expect(fromProduct.headers.get("access-control-allow-credentials")).toBe("true");
  const foreign = await call("account/public-key/read", undefined, {
    method: "GET",
    query: "?identifier=ana",
    token: null,
    cookie: bea.token,
    origin: "https://evil.example",
  });
  expect(foreign).toMatchObject({ status: 403, body: { reason: "origin" } });
  expect(foreign.headers.get("access-control-allow-origin")).toBeNull();
  test_.server.limits = { difficulty: 1, publicKeyReadsPerAccount: { capacity: 1, refillPerSecond: 1 / 60 } };
  await call("account/public-key/read", { identifier: "ana" });
  const limited = await call("account/public-key/read", { account: ana.accountId });
  expect(limited).toMatchObject({ status: 429, body: { reason: "rate-limit", retryAfterSeconds: 60 } });
  expect(limited.headers.get("retry-after")).toBe("60");
});

test("an Access's own public keys (an artificial intelligence's only) and its device share", async () => {
  const agent = await createAccess(test_.server.database, {
    type: "artificial-intelligence",
    accountId: ana.accountId,
    applicationId: await serverApplicationId(test_.server),
  });
  const { encryptionPublicKey, signingPublicKey } = TEST_ACCOUNT_KEY;
  expect(await call("access/key/set", { encryptionPublicKey, signingPublicKey }, { token: agent.token })).toMatchObject(
    {
      status: 200,
    },
  );
  expect(await call("access/key/set", { encryptionPublicKey, signingPublicKey })).toMatchObject({
    status: 422,
    body: { reason: "type" },
  });
  const deviceRead = () => call("account/key/device-share/read", undefined, { method: "GET" });
  expect(await deviceRead()).toMatchObject({ body: { result: { share: null } } });
  const share = TEST_ACCOUNT_KEY.salt;
  expect(await call("account/key/device-share/create", { share })).toMatchObject({ status: 200 });
  expect(await call("account/key/device-share/create", { share: "x" })).toMatchObject({ status: 422 });
  expect(await deviceRead()).toMatchObject({ body: { result: { share } } });
});

test("every route refuses a body without its values, and a passkey route without a relying party", async () => {
  for (const path of [
    "passkey/delete",
    "account/key/create",
    "account/key/wrap/add",
    "account/key/wrap/delete",
    "account/key/recovery/set",
    "access/key/set",
  ])
    expect(await call(path, { passkeyId: 1 }), path).toMatchObject({ status: 400, body: { reason: "input" } });
  const withoutParty = { ...test_.server, relyingParty: undefined };
  for (const path of ["passkey/registration/start", "passkey/registration/complete"]) {
    const response = await answerKeyRoute(
      new Request(`https://account.example.com/api/${path}`, {
        method: "POST",
        headers: { authorization: `Bearer ${ana.token}` },
        body: "{}",
      }),
      { server: withoutParty, path: path.split("/"), origins: [], clientAddress: "192.0.2.1" },
    );
    expect([response.status, (await response.json()).reason]).toEqual([422, "passkey"]);
  }
});

test("encryption set up with the passkey just used wraps the key for it at once; passkey sign-ins have a limit", async () => {
  const { passkeyId } = await registerTestPasskey(test_.server, ana.accountId);
  const { salt, wrappedKey } = TEST_ACCOUNT_KEY;
  expect(
    await call("account/key/create", { ...TEST_ACCOUNT_SETUP, passkeyWrap: { passkeyId, salt, wrappedKey } }),
  ).toMatchObject({ status: 200 });
  expect((await call("account/key/read", undefined, { method: "GET" })).body.result.key.passkeyWraps).toEqual([
    expect.objectContaining({ passkeyId }),
  ]);
  test_.server.limits = { difficulty: 1, passkeyAuthenticationsPerAddress: { capacity: 1, refillPerSecond: 1 / 30 } };
  const start = async () =>
    call("passkey/authentication/start", { solution: await createTestSolution(test_.server) }, { token: null });
  await start();
  expect(await start()).toMatchObject({ status: 429, body: { reason: "rate-limit", retryAfterSeconds: 30 } });
});

test("an Application's own client_credentials token opens none of the account's keys, not even its owner's", async () => {
  const { database } = test_.server;
  const applicationId = await serverApplicationId(test_.server);
  const { owner_account_id: owner } = await database
    .selectFrom("application")
    .select("owner_account_id")
    .where("id", "=", applicationId)
    .executeTakeFirstOrThrow();
  const secret = await createApplicationSecret(database, { actorAccountId: owner, applicationId: applicationId });
  if (!secret.created) throw new Error(secret.reason);
  const response = await handleApplicationTokenRequest(
    test_.server,
    new Request("https://account.example.com/api/oauth/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${Buffer.from(`example:${secret.secret}`).toString("base64")}`,
      },
      body: "grant_type=client_credentials",
    }),
    { clientAddress: "192.0.2.1" },
  );
  const { access_token: token } = (await response.json()) as { access_token: string };
  const refused = { status: 403, body: { status: "refused", reason: "authorization" } };
  expect(await call("account/key/read", undefined, { token, method: "GET" })).toMatchObject(refused);
  for (const path of ["account/public-key/read", "passkey/registration/start", "account/key/create"])
    expect(await call(path, {}, { token })).toMatchObject(refused);
});
