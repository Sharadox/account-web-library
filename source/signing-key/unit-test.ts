import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createSignedToken, readSignedToken } from "@sharadox/account-web-library/signed-token";
import {
  currentSigningKey,
  publicSigningKeys,
  pruneSigningKeys,
  rotateSigningKey,
} from "@sharadox/account-web-library/signing-key";

const secret = "a secret for tests with 32 characters or more";
const DAY = 86_400_000;
const now = Date.parse("2026-12-03T12:00:00Z");
let memory: MemoryDatabase<AccountDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("makes the first key when asked, and keeps it", async () => {
  const first = await currentSigningKey(memory.database, { secret, now });
  expect(first.keyId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  expect((await currentSigningKey(memory.database, { secret, now })).keyId).toBe(first.keyId);
});

test("what it signs is read with the published keys, which hold nothing private", async () => {
  const key = await currentSigningKey(memory.database, { secret, now });
  const { keys } = await publicSigningKeys(memory.database, { now });
  expect(keys).toEqual([
    { kty: "EC", crv: "P-256", x: expect.any(String), y: expect.any(String), kid: key.keyId, use: "sig", alg: "ES256" },
  ]);
  const token = createSignedToken({ sub: "a" }, { ...key, type: "JWT" });
  expect(readSignedToken(token, (id) => keys.find(({ kid }) => kid === id))?.claims).toEqual({ sub: "a" });
});

test("the private half is stored encrypted", async () => {
  await currentSigningKey(memory.database, { secret, now });
  const row = await memory.database.selectFrom("signing_key").selectAll().executeTakeFirstOrThrow();
  expect(row.private_key_ciphertext).toMatch(/^v1\./);
  expect(row.public_key).not.toHaveProperty("d");
  await expect(
    currentSigningKey(memory.database, { secret: "another secret with 32 characters or more", now }),
  ).rejects.toThrow();
});

test("rotating signs with a new key, while the old one stays published for a day", async () => {
  const old = await currentSigningKey(memory.database, { secret, now });
  const fresh = await rotateSigningKey(memory.database, { secret, now: now + 1000 });
  expect(fresh.keyId).not.toBe(old.keyId);
  expect((await currentSigningKey(memory.database, { secret, now: now + 2000 })).keyId).toBe(fresh.keyId);
  const ids = async (at: number) => (await publicSigningKeys(memory.database, { now: at })).keys.map(({ kid }) => kid);
  expect((await ids(now + 2000)).sort()).toEqual([old.keyId, fresh.keyId].sort());
  expect(await ids(now + DAY + 2000)).toEqual([fresh.keyId]);
});

test("a key older than 90 days is replaced when next needed", async () => {
  const old = await currentSigningKey(memory.database, { secret, now });
  expect((await currentSigningKey(memory.database, { secret, now: now + 89 * DAY })).keyId).toBe(old.keyId);
  expect((await currentSigningKey(memory.database, { secret, now: now + 91 * DAY })).keyId).not.toBe(old.keyId);
});

test("forgets keys no longer published, never the one in use", async () => {
  await currentSigningKey(memory.database, { secret, now });
  const fresh = await rotateSigningKey(memory.database, { secret, now: now + 1000 });
  expect(await pruneSigningKeys(memory.database, { now: now + 2000 })).toBe(0);
  expect(await pruneSigningKeys(memory.database, { now: now + 2 * DAY })).toBe(1);
  expect((await currentSigningKey(memory.database, { secret, now: now + 2 * DAY })).keyId).toBe(fresh.keyId);
});

test("two servers starting together make one key", async () => {
  const [one, two] = await Promise.all([
    currentSigningKey(memory.database, { secret, now }),
    currentSigningKey(memory.database, { secret, now }),
  ]);
  expect(one.keyId).toBe(two.keyId);
  expect(await memory.database.selectFrom("signing_key").select("id").execute()).toHaveLength(1);
});
