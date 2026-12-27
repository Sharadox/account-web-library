import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { addApplicationAddress } from "@sharadox/account-web-library/application-address";
import { createApplicationSecret } from "@sharadox/account-web-library/application-secret";
import { issueAuthorizationCode } from "@sharadox/account-web-library/authorization-code";
import {
  CLIENT_CREDENTIALS_LIFETIME_SECONDS,
  handleApplicationTokenRequest,
} from "@sharadox/account-web-library/application-token-endpoint";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { codeChallenge } from "@sharadox/account-web-library/code-challenge";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
let context: TestServer;
let owner: string;
let applicationId: string;
let code: string;
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  owner = (await createTestAccount(database, "owner")).accountId;
  const created = await createApplication(database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
  await addApplicationAddress(database, {
    actorAccountId: owner,
    applicationId,
    address: "https://shop.example.com/back",
  });
  const issued = await issueAuthorizationCode(database, {
    accountId: owner,
    applicationIdentifier: "shop",
    returnAddress: "https://shop.example.com/back",
    codeChallenge: codeChallenge(VERIFIER),
    codeChallengeMethod: "S256",
    now: 0,
  });
  if (!issued.issued) throw new Error(issued.reason);
  code = issued.code;
});
afterEach(() => context.close());

const post = (fields: Record<string, string>, headers: Record<string, string> = {}) =>
  handleApplicationTokenRequest(
    context.server,
    new Request("https://example.com/account/application/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
      body: new URLSearchParams(fields),
    }),
    { clientAddress: "203.0.113.7", now: 1_000 },
  );
const grant = { grant_type: "authorization_code", code: "", code_verifier: VERIFIER, client_id: "shop" };

test("exchanges a code for a Bearer Access token", async () => {
  const response = await post({ ...grant, code });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    access_token: expect.stringMatching(/^[\w-]{43}$/),
    token_type: "Bearer",
  });
});

test("answers with OAuth's errors", async () => {
  const notForm = await handleApplicationTokenRequest(
    context.server,
    new Request("https://example.com/token", {
      method: "POST",
      body: "{}",
      headers: { "content-type": "application/json" },
    }),
    { clientAddress: "203.0.113.7" },
  );
  expect([notForm.status, await notForm.json()]).toEqual([400, { error: "invalid_request" }]);
  const noBody = await handleApplicationTokenRequest(
    context.server,
    new Request("https://example.com/token", { method: "POST" }),
    {
      clientAddress: "203.0.113.7",
    },
  );
  expect(noBody.status).toBe(400);
  const grantType = await post({ ...grant, code, grant_type: "refresh_token" });
  expect([grantType.status, await grantType.json()]).toEqual([400, { error: "unsupported_grant_type" }]);
  const missing = await post({ grant_type: "authorization_code", client_id: "shop" });
  expect([missing.status, await missing.json()]).toEqual([400, { error: "invalid_request" }]);
  const noClient = await post({ grant_type: "authorization_code", code, code_verifier: VERIFIER });
  expect([noClient.status, await noClient.json()]).toEqual([400, { error: "invalid_request" }]);
  const unknown = await post({ ...grant, code, client_id: "none" });
  expect([unknown.status, await unknown.json()]).toEqual([401, { error: "invalid_client" }]);
  const wrong = await post({ ...grant, code: "wrong" });
  expect([wrong.status, await wrong.json()]).toEqual([400, { error: "invalid_grant" }]);
});

test("takes the secret from HTTP Basic", async () => {
  const secret = await createApplicationSecret(context.server.database, { actorAccountId: owner, applicationId });
  if (!secret.created) throw new Error(secret.reason);
  const fields = { grant_type: grant.grant_type, code_verifier: VERIFIER };
  const basic = `Basic ${Buffer.from(`shop:${secret.secret}`).toString("base64")}`;
  expect((await post({ ...fields, code }, { authorization: basic })).status).toBe(200);
});

test("slows down a flood", async () => {
  context.server.limits = {
    ...context.server.limits,
    applicationRequestsPerAddress: { capacity: 1, refillPerSecond: 1 / 30 },
  };
  await post({ ...grant, code: "a" });
  const response = await post({ ...grant, code: "b" });
  expect([response.status, response.headers.get("retry-after"), await response.json()]).toEqual([
    429,
    "30",
    { error: "slow_down" },
  ]);
});

test("gives a confidential Application its own short Access for client_credentials, as its owner, in it alone", async () => {
  const secret = await createApplicationSecret(context.server.database, { actorAccountId: owner, applicationId });
  if (!secret.created) throw new Error(secret.reason);
  const basic = { authorization: `Basic ${Buffer.from(`shop:${secret.secret}`).toString("base64")}` };
  const response = await post({ grant_type: "client_credentials" }, basic);
  expect(response.status).toBe(200);
  const body = (await response.json()) as { access_token: string };
  expect(body).toEqual({
    access_token: expect.stringMatching(/^[\w-]{43}$/),
    token_type: "Bearer",
    expires_in: CLIENT_CREDENTIALS_LIFETIME_SECONDS,
  });
  expect(CLIENT_CREDENTIALS_LIFETIME_SECONDS).toBe(3600);
  const access = await readAccess(context.server.database, {
    token: body.access_token,
    applicationIdentifier: "shop",
    now: 1_000,
  });
  expect(access).toEqual(
    expect.objectContaining({
      accountId: owner,
      applicationId,
      type: "application",
      authorizations: [],
      noAction: true,
      expiresAt: new Date(1_000 + 3_600_000),
    }),
  );
  expect(
    await readAccess(context.server.database, { token: body.access_token, applicationIdentifier: "example" }),
  ).toBeUndefined();
  // The form's secret works too.
  const form = await post({ grant_type: "client_credentials", client_id: "shop", client_secret: secret.secret });
  expect(form.status).toBe(200);
});

test("refuses client_credentials without the Application's secret, or asking for a scope", async () => {
  const secret = await createApplicationSecret(context.server.database, { actorAccountId: owner, applicationId });
  if (!secret.created) throw new Error(secret.reason);
  const answer = async (fields: Record<string, string>) => {
    const response = await post({ grant_type: "client_credentials", ...fields });
    return [response.status, await response.json()];
  };
  expect(await answer({})).toEqual([400, { error: "invalid_request" }]);
  expect(await answer({ client_id: "shop" })).toEqual([401, { error: "invalid_client" }]);
  expect(await answer({ client_id: "shop", client_secret: "wrong" })).toEqual([401, { error: "invalid_client" }]);
  expect(await answer({ client_id: "none", client_secret: secret.secret })).toEqual([401, { error: "invalid_client" }]);
  expect(await answer({ client_id: "shop", client_secret: secret.secret, scope: "order:read" })).toEqual([
    400,
    { error: "invalid_scope" },
  ]);
  expect(await context.server.database.selectFrom("access").select("id").execute()).toEqual([]);
});

test("slows down a flood of client_credentials", async () => {
  context.server.limits = {
    ...context.server.limits,
    applicationRequestsPerAddress: { capacity: 1, refillPerSecond: 1 / 30 },
  };
  await post({ grant_type: "client_credentials", client_id: "shop", client_secret: "wrong" });
  const response = await post({ grant_type: "client_credentials", client_id: "shop", client_secret: "wrong" });
  expect([response.status, response.headers.get("retry-after"), await response.json()]).toEqual([
    429,
    "30",
    { error: "slow_down" },
  ]);
});
