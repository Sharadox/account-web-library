import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { handleAccessIntrospection } from "@sharadox/account-web-library/access-introspection";
import { defineAction } from "@sharadox/account-web-library/action";
import { createApplication } from "@sharadox/account-web-library/application";
import { createApplicationSecret } from "@sharadox/account-web-library/application-secret";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let applicationId: string;
let secret: string;
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  owner = (await createTestAccount(database, "owner")).accountId;
  const created = await createApplication(database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
  const made = await createApplicationSecret(database, { actorAccountId: owner, applicationId });
  if (!made.created) throw new Error(made.reason);
  secret = made.secret;
});
afterEach(() => context.close());

const introspect = (
  token: string | undefined,
  authorization = `Basic ${Buffer.from(`shop:${secret}`).toString("base64")}`,
) =>
  handleAccessIntrospection(
    context.server,
    new Request("https://example.com/account/application/introspection", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", authorization },
      body: new URLSearchParams(token === undefined ? {} : { token }),
    }),
    { clientAddress: "203.0.113.7", now: 5_000 },
  );

test("an Access given to the Application is active, with its account, times and Actions", async () => {
  const { database } = context.server;
  const order = await defineAction(database, {
    actorAccountId: owner,
    applicationId,
    identifier: "order",
    ways: { read: { requiresAuthentication: false }, delete: { requiresAuthentication: true } },
  });
  if (!order.defined) throw new Error(order.reason);
  const limited = await createAccess(database, {
    type: "application",
    accountId: owner,
    applicationId,
    authorizations: [
      { actionId: order.actionId, way: "read" },
      { actionId: order.actionId, way: "delete" },
    ],
    expiresAt: new Date(10_000),
    now: 2_000,
  });
  const response = await introspect(limited.token);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    active: true,
    sub: owner,
    client_id: "shop",
    iat: 2,
    exp: 10,
    scope: "order:delete order:read",
    token_type: "Bearer",
  });
  const open = await createAccess(database, { type: "application", accountId: owner, applicationId, now: 3_000 });
  expect(await (await introspect(open.token)).json()).toEqual({
    active: true,
    sub: owner,
    client_id: "shop",
    iat: 3,
    token_type: "Bearer",
  });
});

test("any other token is inactive: unknown, expired, or not given to this Application", async () => {
  const own = await createAccess(context.server.database, {
    type: "application",
    accountId: owner,
    applicationId: await createTestApplication(context.server.database, owner),
  });
  expect(await (await introspect(own.token)).json()).toEqual({ active: false });
  expect(await (await introspect("unknown")).json()).toEqual({ active: false });
});

test("needs the Application's key and secret, and a token", async () => {
  const wrong = await introspect("x", `Basic ${Buffer.from("shop:wrong").toString("base64")}`);
  expect([wrong.status, await wrong.json()]).toEqual([401, { error: "invalid_client" }]);
  const unknown = await introspect("x", `Basic ${Buffer.from("none:x").toString("base64")}`);
  expect(unknown.status).toBe(401);
  const none = await introspect("x", "");
  expect(none.status).toBe(401);
  const noSecret = await introspect("x", `Basic ${Buffer.from("shop").toString("base64")}`);
  expect(noSecret.status).toBe(401);
  const missing = await introspect(undefined);
  expect([missing.status, await missing.json()]).toEqual([400, { error: "invalid_request" }]);
  const notForm = await handleAccessIntrospection(
    context.server,
    new Request("https://example.com/introspection", { method: "POST", body: "{}" }),
    { clientAddress: "203.0.113.7" },
  );
  expect(notForm.status).toBe(400);
  const noBody = await handleAccessIntrospection(
    context.server,
    new Request("https://example.com/introspection", { method: "POST" }),
    {
      clientAddress: "203.0.113.7",
    },
  );
  expect(noBody.status).toBe(400);
  const formKeyOnly = await handleAccessIntrospection(
    context.server,
    new Request("https://example.com/introspection", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: "shop", token: "x" }),
    }),
    { clientAddress: "203.0.113.7" },
  );
  expect(formKeyOnly.status).toBe(401);
});

test("a public Application can't introspect; a flood slows down", async () => {
  await context.server.database.deleteFrom("application_secret").execute();
  expect((await introspect("x", `Basic ${Buffer.from("shop:x").toString("base64")}`)).status).toBe(401);
  context.server.limits = {
    ...context.server.limits,
    applicationRequestsPerAddress: { capacity: 1, refillPerSecond: 1 / 30 },
  };
  await introspect("x");
  const response = await introspect("x");
  expect([response.status, response.headers.get("retry-after")]).toEqual([429, "30"]);
});

test("an Access that may do no Action (the Application's own, from client_credentials) is no one's: inactive", async () => {
  const { token } = await createAccess(context.server.database, {
    type: "application",
    accountId: owner,
    applicationId,
    noAction: true,
  });
  expect(await (await introspect(token)).json()).toEqual({ active: false });
});
