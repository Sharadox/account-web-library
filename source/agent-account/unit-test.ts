import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, expect, test } from "vitest";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { checkAccess } from "@sharadox/account-web-library/access-check";
import {
  addAgentKey,
  createAgent,
  issueAgentToken,
  listAgents,
  ownsAgent,
  removeAgent,
  revokeAgentKey,
} from "@sharadox/account-web-library/agent-account";
import { authenticateClient } from "@sharadox/account-web-library/client-authentication";
import { createMemoryPictureStorage } from "@sharadox/account-web-library/memory-picture-storage";
import { createSignedToken } from "@sharadox/account-web-library/signed-token";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";

const now = Date.parse("2026-12-03T12:00:00Z");
const AUDIENCE = "https://account.example.com";
let memory: MemoryDatabase<AccountDatabase>;
let ownerId: string;
let stranger: string;
beforeEach(async () => {
  memory = await createTestAccountDatabase();
  await createTestClient(memory.database);
  ownerId = (await createTestPerson(memory.database, "ana", now)).accountId;
  stranger = (await createTestPerson(memory.database, "rui", now)).accountId;
});
afterEach(() => memory.close());

const pair = () => generateKeyPairSync("ec", { namedCurve: "P-256" });
const create = (change: Partial<Parameters<typeof createAgent>[1]> = {}) =>
  createAgent(memory.database, { ownerId, name: "Planner", identifier: "ana-planner", now, ...change });
const made = async () => {
  const result = await create();
  if (!result.created) throw new Error(result.reason);
  return result.agentId;
};
const add = (agentId: string, publicKey: unknown, change: Partial<Parameters<typeof addAgentKey>[1]> = {}) =>
  addAgentKey(memory.database, { ownerId, agentId, name: "Server", publicKey, now, ...change });
const withKey = async () => {
  const agentId = await made();
  const keys = pair();
  const added = await add(agentId, keys.publicKey.export({ format: "jwk" }));
  if (!added.added) throw new Error(added.reason);
  return { agentId, keyId: added.keyId, privateKey: keys.privateKey };
};
const proves = ({ agentId, keyId, privateKey }: Awaited<ReturnType<typeof withKey>>) =>
  authenticateClient(memory.database, {
    fields: new URLSearchParams({
      client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
      client_assertion: createSignedToken(
        { iss: agentId, sub: agentId, aud: AUDIENCE, exp: now / 1000 + 60, jti: uuidVersion7() },
        { privateKey, keyId, type: "JWT" },
      ),
    }),
    audience: [AUDIENCE],
    now,
  });

test("an agent belongs to its owner, and signs in with its own key", async () => {
  const agent = await withKey();
  expect(await proves(agent)).toEqual({
    authenticated: true,
    holder: { kind: "agent", accountId: agent.agentId, ownerId },
  });
  expect(await listAgents(memory.database, { ownerId })).toEqual([
    {
      id: agent.agentId,
      name: "Planner",
      identifier: "ana-planner",
      createdAt: new Date(now),
      keys: [{ id: agent.keyId, name: "Server", createdAt: new Date(now), lastUsedAt: new Date(now) }],
    },
  ]);
  expect(await listAgents(memory.database, { ownerId: stranger })).toEqual([]);
});

test("its token does what it and its owner may do, for 10 minutes", async () => {
  const agentId = await made();
  const issued = await issueAgentToken(memory.database, { agentId, scope: ["platform.job.read"], now });
  expect(issued).toEqual({ accessToken: expect.any(String), expiresInSeconds: 600 });
  const check = (at = now) =>
    checkAccess(memory.database, { token: issued.accessToken, application: "platform", now: at });
  expect(await check()).toMatchObject({
    active: true,
    accountId: agentId,
    ownerId,
    permissions: ["platform.job.read"],
  });
  expect((await check(now + 600_000)).active).toBe(false);
  await memory.database.deleteFrom("role_permission").execute();
  expect(await check()).toMatchObject({ permissions: [] });
});

test("a revoked key signs in no more, and tokens it got stop at once", async () => {
  const agent = await withKey();
  const { accessToken } = await issueAgentToken(memory.database, { agentId: agent.agentId, scope: [], now });
  const revoke = (owner: string) =>
    revokeAgentKey(memory.database, { ownerId: owner, agentId: agent.agentId, keyId: agent.keyId, now });
  expect(await revoke(stranger)).toEqual({ revoked: false });
  expect(await revoke(ownerId)).toEqual({ revoked: true });
  expect(await revoke(ownerId)).toEqual({ revoked: false });
  expect((await proves(agent)).authenticated).toBe(false);
  expect((await checkAccess(memory.database, { token: accessToken, application: "platform", now })).active).toBe(false);
});

test("only a P-256 public key is taken, never a private one", async () => {
  const agentId = await made();
  const { publicKey, privateKey } = pair();
  const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ format: "jwk" });
  for (const wrong of [
    privateKey.export({ format: "jwk" }),
    rsa,
    { ...publicKey.export({ format: "jwk" }), x: "nonsense" },
    // Not a point of the curve.
    { ...publicKey.export({ format: "jwk" }), x: "A".repeat(43), y: "B".repeat(42) + "A" },
    "text",
    null,
  ])
    expect(await add(agentId, wrong)).toEqual({ added: false, reason: "key-invalid" });
  const good = publicKey.export({ format: "jwk" });
  expect(await add(agentId, good, { name: "" })).toEqual({ added: false, reason: "name-invalid" });
  expect(await add(agentId, good, { ownerId: stranger })).toEqual({ added: false, reason: "no-agent" });
  // Anything else in the key is left out.
  expect((await add(agentId, { ...good, extra: "x" })).added).toBe(true);
  const stored = await memory.database.selectFrom("agent_key").select("public_key").executeTakeFirstOrThrow();
  expect(Object.keys(stored.public_key).sort()).toEqual(["crv", "kty", "x", "y"]);
});

test("at most 5 keys an agent, and 10 agents a person", async () => {
  const agentId = await made();
  const key = pair().publicKey.export({ format: "jwk" });
  for (let count = 0; count < 5; count++) expect((await add(agentId, key)).added).toBe(true);
  expect(await add(agentId, key)).toEqual({ added: false, reason: "too-many" });
  for (let count = 1; count < 10; count++) expect((await create({ identifier: `agent-${count}` })).created).toBe(true);
  expect(await create({ identifier: "one-more" })).toEqual({ created: false, reason: "too-many" });
});

test("an agent needs a name and a free identifier, and a person as its owner", async () => {
  expect(await create({ name: "" })).toEqual({ created: false, reason: "name-invalid" });
  expect(await create({ identifier: "a--b" })).toEqual({ created: false, reason: "identifier-invalid" });
  expect(await create({ identifier: "RUI" })).toEqual({ created: false, reason: "identifier-taken" });
  const agentId = await made();
  expect(await create({ ownerId: agentId, identifier: "nested" })).toEqual({ created: false, reason: "no-account" });
});

test("another database failure isn't hidden", async () => {
  await memory.database.schema.dropTable("identifier").cascade().execute();
  await expect(create()).rejects.toThrow();
});

test("removing an agent takes everything it had, and only its owner can", async () => {
  const agent = await withKey();
  const remove = (owner: string) =>
    removeAgent(memory.database, createMemoryPictureStorage(), {
      ownerId: owner,
      agentId: agent.agentId,
      ledgerPepper: "pepper",
      now,
    });
  expect(await ownsAgent(memory.database, { ownerId: stranger, agentId: agent.agentId })).toBe(false);
  expect(await remove(stranger)).toEqual({ removed: false });
  expect(await remove(ownerId)).toEqual({ removed: true });
  expect((await proves(agent)).authenticated).toBe(false);
  expect(await listAgents(memory.database, { ownerId })).toEqual([]);
});

test("the time is now when not given", async () => {
  const created = await createAgent(memory.database, { ownerId, name: "Now", identifier: "now" });
  if (!created.created) throw new Error(created.reason);
  const { agentId } = created;
  const added = await addAgentKey(memory.database, {
    ownerId,
    agentId,
    name: "Now",
    publicKey: pair().publicKey.export({ format: "jwk" }),
  });
  if (!added.added) throw new Error(added.reason);
  await issueAgentToken(memory.database, { agentId, scope: [] });
  expect((await revokeAgentKey(memory.database, { ownerId, agentId, keyId: added.keyId })).revoked).toBe(true);
  const storage = createMemoryPictureStorage();
  expect((await removeAgent(memory.database, storage, { ownerId, agentId, ledgerPepper: "p" })).removed).toBe(true);
});
