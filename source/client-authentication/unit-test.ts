import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, expect, test } from "vitest";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { authenticateClient, pruneUsedAssertions } from "@sharadox/account-web-library/client-authentication";
import { createSignedToken } from "@sharadox/account-web-library/signed-token";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";

const now = Date.parse("2026-12-03T12:00:00Z");
const seconds = now / 1000;
const audience = ["https://account.example.com", "https://account.example.com/api/oauth/token"];
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const stranger = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
const jwk = JSON.stringify(publicKey.export({ format: "jwk" }));
const TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";

let memory: MemoryDatabase<AccountDatabase>;
let clientId: string;
beforeEach(async () => {
  memory = await createTestAccountDatabase();
  clientId = await createTestClient(memory.database);
});
afterEach(() => memory.close());

const withKey = () => memory.database.updateTable("client").set({ public_key: jwk }).execute();
const assertion = (claims: Record<string, unknown> = {}, key = privateKey, keyId = "any") =>
  createSignedToken(
    { iss: "platform", sub: "platform", aud: audience[0], exp: seconds + 60, jti: uuidVersion7(), ...claims },
    { privateKey: key, keyId, type: "JWT" },
  );
const authenticate = (fields: Record<string, string>) =>
  authenticateClient(memory.database, { fields: new URLSearchParams(fields), audience, now });
const signed = (token: string, more: Record<string, string> = {}) =>
  authenticate({ client_assertion_type: TYPE, client_assertion: token, ...more });
const refused = { authenticated: false };
const platform = { kind: "client", id: "", key: "platform", name: "Platform", trusted: true };

test("a client without a key is named by its id alone", async () => {
  expect(await authenticate({ client_id: "platform" })).toEqual({
    authenticated: true,
    holder: { ...platform, id: clientId, proved: false },
  });
  expect(await authenticate({ client_id: "nobody" })).toEqual(refused);
  expect(await authenticate({})).toEqual(refused);
});

test("a client with a key must sign", async () => {
  await withKey();
  expect(await authenticate({ client_id: "platform" })).toEqual(refused);
  expect(await signed(assertion())).toEqual({
    authenticated: true,
    holder: { ...platform, id: clientId, proved: true },
  });
  expect((await signed(assertion({ aud: audience }), { client_id: "platform" })).authenticated).toBe(true);
});

test("a signature works once", async () => {
  await withKey();
  const token = assertion();
  expect((await signed(token)).authenticated).toBe(true);
  expect(await signed(token)).toEqual(refused);
});

test("refuses any other key, name, audience, time or form", async () => {
  await withKey();
  for (const token of [
    assertion({}, stranger),
    assertion({ iss: "shop" }),
    assertion({ sub: "shop" }),
    assertion({ iss: "nobody", sub: "nobody" }),
    assertion({ iss: 1, sub: 1 }),
    assertion({ aud: "https://elsewhere.example.com" }),
    assertion({ aud: undefined }),
    assertion({ exp: seconds }),
    assertion({ exp: seconds + 301 }),
    assertion({ exp: "soon" }),
    assertion({ nbf: seconds + 60 }),
    assertion({ jti: undefined }),
    assertion({ jti: "j".repeat(201) }),
    "nothing",
  ])
    expect(await signed(token)).toEqual(refused);
  expect(await signed(assertion(), { client_id: "shop" })).toEqual(refused);
  expect(await authenticate({ client_assertion: assertion() })).toEqual(refused);
  expect(await authenticate({ client_assertion: assertion(), client_assertion_type: "other" })).toEqual(refused);
  expect(await authenticate({ client_assertion_type: TYPE })).toEqual(refused);
});

test("a client without a key can't sign", async () => {
  expect(await signed(assertion())).toEqual(refused);
});

test("a field given twice is refused", async () => {
  const fields = new URLSearchParams([
    ["client_id", "platform"],
    ["client_id", "platform"],
  ]);
  expect(await authenticateClient(memory.database, { fields, audience, now })).toEqual(refused);
});

const agent = async () => {
  const { accountId: ownerId } = await createTestPerson(memory.database, "ana");
  const accountId = uuidVersion7();
  const keyId = uuidVersion7();
  await memory.database.transaction().execute(async (transaction) => {
    await transaction
      .insertInto("account")
      .values({ id: accountId, kind: "agent", name: "Robot", owner_id: ownerId })
      .execute();
    await transaction
      .insertInto("identifier")
      .values({ id: uuidVersion7(), value: "robot", account_id: accountId })
      .execute();
  });
  await memory.database
    .insertInto("agent_key")
    .values({ id: keyId, account_id: accountId, name: "Key", public_key: jwk })
    .execute();
  return { accountId, keyId, ownerId };
};

test("an agent signs in with its own key, named in the signature", async () => {
  const { accountId, keyId, ownerId } = await agent();
  const claims = { iss: accountId, sub: accountId };
  expect(await signed(assertion(claims, privateKey, keyId))).toEqual({
    authenticated: true,
    holder: { kind: "agent", accountId, ownerId },
  });
  const key = await memory.database.selectFrom("agent_key").select("last_used_at").executeTakeFirstOrThrow();
  expect(key.last_used_at).toEqual(new Date(now));
  expect(await signed(assertion(claims, privateKey, "any"))).toEqual(refused);
  expect(await signed(assertion(claims, privateKey, uuidVersion7()))).toEqual(refused);
  expect(await signed(assertion(claims, stranger, keyId))).toEqual(refused);
  expect(await authenticate({ client_id: accountId })).toEqual(refused);
});

test("an agent's revoked key stops working", async () => {
  const { accountId, keyId } = await agent();
  await memory.database
    .updateTable("agent_key")
    .set({ revoked_at: new Date(now) })
    .execute();
  expect(await signed(assertion({ iss: accountId, sub: accountId }, privateKey, keyId))).toEqual(refused);
});

test("forgets used signatures once they have expired", async () => {
  await withKey();
  await signed(assertion());
  expect(await pruneUsedAssertions(memory.database, { now })).toBe(0);
  expect(await pruneUsedAssertions(memory.database, { now: now + 61_000 })).toBe(1);
  expect(await pruneUsedAssertions(memory.database)).toBe(0);
});

test("the time is now when not given", async () => {
  await withKey();
  const fields = new URLSearchParams({
    client_assertion_type: TYPE,
    client_assertion: assertion({ exp: Math.floor(Date.now() / 1000) + 60 }),
  });
  expect((await authenticateClient(memory.database, { fields, audience })).authenticated).toBe(true);
});
