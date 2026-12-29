import { afterEach, beforeEach, expect, test } from "vitest";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { readLastActiveDay } from "@sharadox/account-web-library/account-activity";
import { createApplication } from "@sharadox/account-web-library/application";
import { addApplicationAddress } from "@sharadox/account-web-library/application-address";
import { createApplicationSecret } from "@sharadox/account-web-library/application-secret";
import { listAccountRoles } from "@sharadox/account-web-library/role";
import { exchangeAuthorizationCode, issueAuthorizationCode } from "@sharadox/account-web-library/authorization-code";
import { codeChallenge } from "@sharadox/account-web-library/code-challenge";
import { accountTables } from "@sharadox/account-web-library/account-server";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const RETURN = "https://shop.example.com/back";
let context: TestServer;
let owner: string;
let ana: string;
let applicationId: string;
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  owner = (await createTestAccount(database, "owner")).accountId;
  ana = (await createTestAccount(database, "ana")).accountId;
  const created = await createApplication(database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
  await addApplicationAddress(database, { actorAccountId: owner, applicationId, address: RETURN });
});
afterEach(() => context.close());

const issue = (overrides: Partial<Parameters<typeof issueAuthorizationCode>[1]> = {}) =>
  issueAuthorizationCode(context.server.database, {
    accountId: ana,
    applicationIdentifier: "shop",
    returnAddress: RETURN,
    codeChallenge: codeChallenge(VERIFIER),
    codeChallengeMethod: "S256",
    now: 0,
    ...overrides,
  });
const exchange = (code: string, overrides: Partial<Parameters<typeof exchangeAuthorizationCode>[1]> = {}) =>
  exchangeAuthorizationCode(context.server, {
    applicationIdentifier: "shop",
    code,
    codeVerifier: VERIFIER,
    clientAddress: "203.0.113.7",
    now: 1_000,
    ...overrides,
  });

test("a code for a registered return address, exchanged once with its PKCE verifier for an Access of the Application", async () => {
  const issued = await issue();
  if (!issued.issued) throw new Error(issued.reason);
  expect(issued.expiresAt).toEqual(new Date(60_000));
  expect((await listAccountRoles(context.server.database, { accountId: ana, includeIndex: true })).items).toEqual([
    { applicationIdentifier: "shop", roleIdentifier: "shop-index" },
  ]);
  expect((await issue()).issued).toBe(true);
  const exchanged = await exchange(issued.code);
  if (!exchanged.exchanged) throw new Error(exchanged.reason);
  expect(await readLastActiveDay(context.server.database, { accountId: ana })).toBe("1970-01-01");
  const access = await readAccess(context.server.database, {
    applicationIdentifier: "shop",
    token: exchanged.token,
    now: 2_000,
  });
  // A person signing in with the Application made it: a human Access.
  expect(access).toMatchObject({
    id: exchanged.accessId,
    accountId: ana,
    applicationId,
    expiresAt: null,
    type: "human",
  });
  expect(
    await readAccess(context.server.database, { applicationIdentifier: "example", token: exchanged.token }),
  ).toBeUndefined();
  expect(await exchange(issued.code)).toEqual({ exchanged: false, reason: "code" });
});

test("refuses unknown applications, unregistered addresses and challenges that aren't S256", async () => {
  expect(await issue({ applicationIdentifier: "none" })).toEqual({ issued: false, reason: "application" });
  expect(await issue({ returnAddress: "https://shop.example.com/other" })).toEqual({
    issued: false,
    reason: "address",
  });
  expect(await issue({ codeChallengeMethod: "plain" })).toEqual({ issued: false, reason: "challenge" });
  expect(await issue({ codeChallenge: "short" })).toEqual({ issued: false, reason: "challenge" });
});

test("a code is refused once expired, with a wrong verifier (and then spent), or for another application", async () => {
  const late = await issue();
  if (!late.issued) throw new Error(late.reason);
  expect(await exchange(late.code, { now: 60_000 })).toEqual({ exchanged: false, reason: "code" });
  const wrong = await issue();
  if (!wrong.issued) throw new Error(wrong.reason);
  expect(await exchange(wrong.code, { codeVerifier: "x".repeat(43) })).toEqual({ exchanged: false, reason: "code" });
  expect(await exchange(wrong.code)).toEqual({ exchanged: false, reason: "code" });
  expect(await exchange("anything", { applicationIdentifier: "none" })).toEqual({
    exchanged: false,
    reason: "application",
  });
});

test("an application with a secret must give it", async () => {
  const secret = await createApplicationSecret(context.server.database, { actorAccountId: owner, applicationId });
  if (!secret.created) throw new Error(secret.reason);
  const issued = await issue();
  if (!issued.issued) throw new Error(issued.reason);
  expect(await exchange(issued.code)).toEqual({ exchanged: false, reason: "secret" });
  expect(await exchange(issued.code, { applicationSecret: "wrong" })).toEqual({ exchanged: false, reason: "secret" });
  expect((await exchange(issued.code, { applicationSecret: secret.secret })).exchanged).toBe(true);
});

test("limits the requests from one address group", async () => {
  context.server.limits = {
    ...context.server.limits,
    applicationRequestsPerAddress: { capacity: 1, refillPerSecond: 1 / 60 },
  };
  await exchange("a");
  expect(await exchange("b")).toEqual({ exchanged: false, reason: "rate-limit", retryAfterSeconds: 60 });
});

test("issuing and exchanging join a caller's transaction (acting as an Application Account)", async () => {
  const { server } = context;
  await accountTables(server)
    .transaction()
    .execute(async (transaction) => {
      const issued = await issueAuthorizationCode(transaction, {
        accountId: ana,
        applicationIdentifier: "shop",
        returnAddress: RETURN,
        codeChallenge: codeChallenge(VERIFIER),
        codeChallengeMethod: "S256",
        now: 0,
      });
      if (!issued.issued) throw new Error(issued.reason);
      const exchanged = await exchangeAuthorizationCode(
        { ...server, database: transaction },
        {
          applicationIdentifier: "shop",
          code: issued.code,
          codeVerifier: VERIFIER,
          clientAddress: "203.0.113.7",
          now: 1,
        },
      );
      expect(exchanged).toMatchObject({ exchanged: true });
    });
});

test("a branch pattern's feature deployment gets a code off production only", async () => {
  const { database } = context.server;
  await addApplicationAddress(database, {
    actorAccountId: owner,
    applicationId,
    address: "https://*.development.shop.example.com/back",
  });
  const feature = "https://relying-party.development.shop.example.com/back";
  expect((await issue({ returnAddress: feature, environment: "preview" })).issued).toBe(true);
  expect((await issue({ returnAddress: feature, environment: "development" })).issued).toBe(true);
  expect(await issue({ returnAddress: feature, environment: "production" })).toEqual({
    issued: false,
    reason: "address",
  });
  expect(await issue({ returnAddress: feature })).toEqual({ issued: false, reason: "address" });
  // Exact addresses keep working everywhere.
  expect((await issue({ environment: "production" })).issued).toBe(true);
  expect((await issue({ environment: "preview" })).issued).toBe(true);
});
