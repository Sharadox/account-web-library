import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { checkAccess } from "@sharadox/account-web-library/access-check";
import { createApiKey, listApiKeys, pruneApiKeys, revokeApiKey } from "@sharadox/account-web-library/api-key";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";

const DAY = 86_400_000;
const now = Date.parse("2026-12-03T12:00:00Z");
let memory: MemoryDatabase<AccountDatabase>;
let accountId: string;
beforeEach(async () => {
  memory = await createTestAccountDatabase();
  await createTestClient(memory.database);
  ({ accountId } = await createTestPerson(memory.database, "ana", now));
});
afterEach(() => memory.close());

const SCOPE = ["platform.job.read"];
const create = (change: Partial<Parameters<typeof createApiKey>[1]> = {}) =>
  createApiKey(memory.database, {
    accountId,
    name: "Reports",
    scope: SCOPE,
    days: 30,
    prefix: "lpd_key_",
    now,
    ...change,
  });
const made = async () => {
  const result = await create();
  if (!result.created) throw new Error(result.reason);
  return result;
};
const check = (token: string, at = now) => checkAccess(memory.database, { token, application: "platform", now: at });

test("a key is shown once, stored as a hash, and works within its scope", async () => {
  const { key, keyId } = await made();
  expect(key).toMatch(/^lpd_key_[A-Za-z0-9_-]{43}$/);
  expect(JSON.stringify(await memory.database.selectFrom("api_key").selectAll().execute())).not.toContain(key);
  expect(await check(key)).toEqual({
    active: true,
    accountId,
    ownerId: null,
    client: null,
    grantId: null,
    scope: SCOPE,
    permissions: SCOPE,
    expiresAt: new Date(now + 30 * DAY),
  });
  expect((await listApiKeys(memory.database, { accountId, now }))[0]).toMatchObject({
    id: keyId,
    name: "Reports",
    scope: SCOPE,
    lastUsedAt: new Date(now),
  });
});

test("its last use is written at most once a minute", async () => {
  const { key } = await made();
  const used = async () => (await listApiKeys(memory.database, { accountId, now }))[0]!.lastUsedAt;
  await check(key);
  await check(key, now + 30_000);
  expect(await used()).toEqual(new Date(now));
  await check(key, now + 61_000);
  expect(await used()).toEqual(new Date(now + 61_000));
});

test("it stops when it expires, when it is revoked, and when its account loses the permission", async () => {
  const { key, keyId } = await made();
  expect((await check(key, now + 30 * DAY)).active).toBe(false);
  await memory.database.deleteFrom("role_permission").execute();
  expect(await check(key)).toMatchObject({ active: true, permissions: [] });
  expect(await revokeApiKey(memory.database, { accountId, keyId, now })).toEqual({ revoked: true });
  expect((await check(key)).active).toBe(false);
  expect(await listApiKeys(memory.database, { accountId, now })).toEqual([]);
  expect(await revokeApiKey(memory.database, { accountId, keyId, now })).toEqual({ revoked: false });
});

test("nobody revokes someone else's key", async () => {
  const { key, keyId } = await made();
  const { accountId: other } = await createTestPerson(memory.database, "rui", now);
  expect(await revokeApiKey(memory.database, { accountId: other, keyId, now })).toEqual({ revoked: false });
  expect((await check(key)).active).toBe(true);
});

test("a key never gets more than its account holds", async () => {
  expect(await create({ scope: ["account.role.assign"] })).toEqual({ created: false, reason: "escalation" });
  expect(await create({ scope: ["nothing.real"] })).toEqual({ created: false, reason: "escalation" });
  // Being known, or keeping access, isn't for keys.
  expect(await create({ scope: ["openid"] })).toEqual({ created: false, reason: "escalation" });
});

test("a key needs a name, something to do, and 1 to 90 days", async () => {
  expect(await create({ name: " " })).toEqual({ created: false, reason: "name-invalid" });
  expect(await create({ scope: [] })).toEqual({ created: false, reason: "scope" });
  for (const days of [0, 91, 1.5]) expect(await create({ days })).toEqual({ created: false, reason: "days" });
  expect((await create({ days: 90, scope: [...SCOPE, ...SCOPE] })).created).toBe(true);
});

test("at most 20 working keys", async () => {
  for (let count = 0; count < 20; count++) expect((await create()).created).toBe(true);
  expect(await create()).toEqual({ created: false, reason: "too-many" });
  const [first] = await listApiKeys(memory.database, { accountId, now });
  await revokeApiKey(memory.database, { accountId, keyId: first!.id, now });
  expect((await create()).created).toBe(true);
});

test("no account, no key", async () => {
  expect(await create({ accountId: "0198f5a2-7a4c-7000-8000-000000000001" })).toEqual({
    created: false,
    reason: "no-account",
  });
});

test("keys that stopped working are forgotten a month later", async () => {
  await made();
  expect(await pruneApiKeys(memory.database, { now: now + 59 * DAY })).toBe(0);
  expect(await pruneApiKeys(memory.database, { now: now + 61 * DAY })).toBe(1);
  expect(await pruneApiKeys(memory.database)).toBe(0);
});

test("the time is now when not given", async () => {
  const result = await createApiKey(memory.database, { accountId, name: "Now", scope: SCOPE, days: 1, prefix: "k_" });
  if (!result.created) throw new Error(result.reason);
  expect(await listApiKeys(memory.database, { accountId })).toHaveLength(1);
  expect((await revokeApiKey(memory.database, { accountId, keyId: result.keyId })).revoked).toBe(true);
});

test("a resource is asked about as with any token, and unknown keys get nothing", async () => {
  const { key } = await made();
  const asked = { application: "platform", resource: "platform:project:1", now };
  expect(await checkAccess(memory.database, { token: key, ...asked })).toMatchObject({ permissions: SCOPE });
  expect(await checkAccess(memory.database, { token: "unknown", ...asked })).toEqual({ active: false });
});
