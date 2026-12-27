import { afterEach, beforeEach, expect, test } from "vitest";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { answerAccountKey, ACCOUNT_KEY_PATHS } from "@sharadox/account-web-library/account-key-answer";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { createAccountKey } from "@sharadox/account-web-library/account-key-create";
import { setUpSubApplication } from "@sharadox/account-web-library/sub-application-set-up";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { TEST_ACCOUNT_KEY, TEST_ACCOUNT_SETUP } from "@sharadox/account-web-library/test-account-key";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let ana: { accountId: string };
let signedIn: { token: string; accessId: string };
let agent: { token: string; accessId: string };
const ORIGIN = "https://example.com";
const COOKIE_NAMES = { access: "__Secure-access", current: "__Secure-access-current" };

beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  const owner = await createTestAccount(database, "owner");
  ana = await createTestAccount(database, "ana");
  const { applicationId: parent } = await setUpAccountApplication(context.server, { ownerAccountId: owner.accountId });
  const { applicationId: calendar } = await setUpSubApplication(context.server, {
    identifier: "calendar",
    parentIdentifier: "example",
    rolePrefix: "calendar",
    actions: [],
    roles: [],
  });
  signedIn = await createAccess(database, { type: "human", accountId: ana.accountId, applicationId: parent });
  agent = await createAccess(database, {
    type: "artificial-intelligence",
    accountId: ana.accountId,
    applicationId: calendar,
  });
});
afterEach(() => context.close());

const call = async (
  path: string,
  {
    method = "POST",
    body,
    cookie = signedIn.token,
    bearer,
    origin = method === "GET" ? undefined : ORIGIN,
  }: { method?: string; body?: unknown; cookie?: string | null; bearer?: string; origin?: string | null } = {},
) => {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = `${COOKIE_NAMES.access}=${cookie}`;
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  if (origin) headers.origin = origin;
  const response = await answerAccountKey(
    new Request(`https://example.com/api/account/key/${path}`, {
      method,
      headers,
      ...(method === "GET" ? {} : { body: typeof body === "string" ? body : JSON.stringify(body ?? {}) }),
    }),
    {
      server: context.server,
      path: path.split("/"),
      origins: [ORIGIN],
      cookieNames: COOKIE_NAMES,
      applicationIdentifier: "calendar",
      parentApplicationIdentifier: "example",
      clientAddress: "192.0.2.1",
    },
  );
  return { status: response.status, headers: response.headers, body: await response.json() };
};

test("the paths a product mounts at /api/account/key/[...path]", () => {
  expect(ACCOUNT_KEY_PATHS).toEqual({
    read: "GET",
    "device-share/create": "POST",
    "device-share/read": "GET",
    "passkey/authentication/start": "POST",
    "passkey/authentication/verify": "POST",
  });
});

test("refusals in order: no Access 401, no route 404, another method 405, a bad body 400; changes only from an allowed origin", async () => {
  expect(await call("nothing", { cookie: null })).toMatchObject({ status: 401, body: { reason: "access" } });
  expect(await call("nothing", { cookie: "wrong" })).toMatchObject({ status: 401 });
  expect(await call("nothing")).toMatchObject({ status: 404, body: { reason: "route" } });
  expect(await call("read", { method: "POST" })).toMatchObject({ status: 405, body: { reason: "method" } });
  const created = await call("device-share/create", { method: "GET" });
  expect([created.status, created.headers.get("allow")]).toEqual([405, "POST"]);
  expect(await call("device-share/create", { body: "{nope" })).toMatchObject({
    status: 400,
    body: { reason: "input" },
  });
  expect(await call("device-share/create", { body: { share: 1 } })).toMatchObject({ status: 400 });
  expect(await call("device-share/create", { body: { share: "x" }, origin: null })).toMatchObject({
    status: 403,
    body: { reason: "origin" },
  });
  expect(
    await call("device-share/create", { body: { share: "x" }, origin: "https://elsewhere.example" }),
  ).toMatchObject({ status: 403 });
  const read = await call("read", { method: "GET" });
  expect(read.headers.get("cache-control")).toBe("private, no-store");
  const cors = await call("read", { method: "GET", origin: ORIGIN });
  expect(cors.headers.get("access-control-allow-origin")).toBe(ORIGIN);
});

test("read: who is unlocking (account and Access) and the account's keys, none before encryption is set up", async () => {
  expect(await call("read", { method: "GET" })).toMatchObject({
    status: 200,
    body: { status: "done", result: { accountId: ana.accountId, accessId: signedIn.accessId, key: null } },
  });
  await createAccountKey(context.server.database, { accountId: ana.accountId, ...TEST_ACCOUNT_SETUP });
  const { body } = await call("read", { method: "GET", bearer: agent.token, cookie: null });
  expect(body.result).toMatchObject({
    accountId: ana.accountId,
    accessId: agent.accessId,
    key: { generation: 1, encryptionPublicKey: TEST_ACCOUNT_KEY.encryptionPublicKey, passkeyWraps: [] },
  });
});

test("the device share of this Access: create (a program needs no Origin), then read; another Access has none", async () => {
  expect(await call("device-share/read", { method: "GET" })).toMatchObject({ body: { result: { share: null } } });
  const share = TEST_ACCOUNT_KEY.salt;
  expect(await call("device-share/create", { body: { share } })).toMatchObject({ status: 200 });
  expect(await call("device-share/create", { body: { share: "short" } })).toMatchObject({
    status: 422,
    body: { reason: "invalid" },
  });
  expect(await call("device-share/read", { method: "GET" })).toMatchObject({ body: { result: { share } } });
  expect(await call("device-share/read", { method: "GET", bearer: agent.token, cookie: null })).toMatchObject({
    body: { result: { share: null } },
  });
  expect(
    await call("device-share/create", { body: { share }, bearer: agent.token, cookie: null, origin: null }),
  ).toMatchObject({ status: 200 });
});

test("a passkey of the account's own opens its data: start, then verify which passkey answered", async () => {
  expect(await call("passkey/authentication/start")).toMatchObject({ status: 422, body: { reason: "passkey" } });
  const { passkey, passkeyId } = await registerTestPasskey(context.server, ana.accountId);
  const started = await call("passkey/authentication/start", { body: { passkeyId } });
  expect(started).toMatchObject({ status: 200, body: { result: { options: { rpId: "example.com" } } } });
  const { options } = started.body.result;
  expect(options.allowCredentials).toHaveLength(1);
  expect(await call("passkey/authentication/verify", { body: {} })).toMatchObject({ status: 400 });
  expect(
    await call("passkey/authentication/verify", { body: { response: passkey.authenticate(options.challenge) } }),
  ).toMatchObject({ status: 200, body: { result: { passkeyId } } });
  expect(
    await call("passkey/authentication/verify", { body: { response: passkey.authenticate(options.challenge) } }),
  ).toMatchObject({ status: 422, body: { reason: "incorrect" } });
  expect(await call("passkey/authentication/start", { body: { passkeyId: 1 } })).toMatchObject({ status: 400 });
  context.server.limits = { difficulty: 1, passkeyAuthenticationsPerAddress: { capacity: 1, refillPerSecond: 1 / 30 } };
  await call("passkey/authentication/start");
  expect(await call("passkey/authentication/start")).toMatchObject({ status: 429, body: { retryAfterSeconds: 30 } });
});
