import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import { checkAccess } from "@sharadox/account-web-library/access-check";
import {
  decideDeviceAuthorization,
  exchangeDeviceCode,
  findDeviceAuthorization,
  pruneDeviceCodes,
  startDeviceAuthorization,
} from "@sharadox/account-web-library/device-authorization";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";
import { createTestServerDatabase } from "@sharadox/account-web-library/test-server";

const now = Date.parse("2026-12-03T12:00:00Z");
let memory: MemoryDatabase<AccountServerDatabase>;
let server: AccountServer;
let clientId: string;
let accountId: string;
beforeEach(async () => {
  memory = await createTestServerDatabase();
  server = { database: memory.database, channels: [], secret: "a secret for tests with 32 characters or more" };
  clientId = await createTestClient(memory.database);
  ({ accountId } = await createTestPerson(memory.database, "ana", now));
});
afterEach(() => memory.close());

const SCOPE = ["platform.job.read", "offline_access"];
const start = () =>
  startDeviceAuthorization(server, {
    clientId,
    scope: SCOPE,
    address: "203.0.113.1",
    userAgent: "Robot".repeat(200),
    now,
  });
const find = (userCode: string, at = now) => findDeviceAuthorization(server, { accountId, userCode, now: at });
const decide = (userCode: string, approved: boolean, at = now) =>
  decideDeviceAuthorization(server, { accountId, userCode, approved, now: at });
const poll = (deviceCode: string, at = now, client = clientId) =>
  exchangeDeviceCode(memory.database, { clientId: client, deviceCode, now: at });

test("a program shows a short code; the person sees who asks, from where, and for what", async () => {
  const started = await start();
  expect(started).toEqual({
    deviceCode: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    userCode: expect.stringMatching(/^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/),
    expiresInSeconds: 600,
    intervalSeconds: 5,
  });
  const stored = JSON.stringify(await memory.database.selectFrom("device_code").selectAll().execute());
  expect(stored).not.toContain(started.deviceCode);
  expect(stored).not.toContain(started.userCode);
  // Typed as people type: any case, spaces, no hyphen.
  expect(await find(started.userCode.toLowerCase().replace("-", " "))).toEqual({
    found: true,
    client: { name: "Platform", trusted: true },
    scope: SCOPE,
    address: "203.0.113.1",
    userAgent: "Robot".repeat(100),
  });
});

test("allowed: the program gets tokens once, for that person", async () => {
  const { deviceCode, userCode } = await start();
  expect(await poll(deviceCode)).toEqual({ granted: false, error: "authorization_pending" });
  expect(await decide(userCode, true)).toEqual({ decided: true });
  const result = await poll(deviceCode, now + 5_000);
  if (!result.granted) throw new Error(result.error);
  expect(result).toMatchObject({ accountId, sessionId: null, scope: SCOPE, refreshToken: expect.any(String) });
  expect(
    await checkAccess(memory.database, { token: result.accessToken, application: "platform", now: now + 5_000 }),
  ).toMatchObject({ active: true, accountId, permissions: ["platform.job.read"] });
  expect(await poll(deviceCode, now + 10_000)).toEqual({ granted: false, error: "invalid_grant" });
});

test("refused: the program is told, and gets nothing", async () => {
  const { deviceCode, userCode } = await start();
  expect(await decide(userCode, false)).toEqual({ decided: true });
  expect(await poll(deviceCode)).toEqual({ granted: false, error: "access_denied" });
  expect(await memory.database.selectFrom("client_grant").selectAll().execute()).toEqual([]);
});

test("a decision is made once, and only while the code lasts", async () => {
  const first = await start();
  expect((await decide(first.userCode, false)).decided).toBe(true);
  expect(await decide(first.userCode, true)).toEqual({ decided: false, reason: "unknown" });
  expect(await find(first.userCode)).toEqual({ found: false, reason: "unknown" });
  const second = await start();
  expect(await decide(second.userCode, true, now + 600_000)).toEqual({ decided: false, reason: "unknown" });
  expect(await poll(second.deviceCode, now + 600_000)).toEqual({ granted: false, error: "expired_token" });
});

test("asking too often is slowed down, and other programs get nothing", async () => {
  const { deviceCode, userCode } = await start();
  await poll(deviceCode);
  expect(await poll(deviceCode, now + 1_000)).toEqual({ granted: false, error: "slow_down" });
  expect(await poll("x".repeat(43))).toEqual({ granted: false, error: "invalid_grant" });
  await decide(userCode, true);
  expect(await poll(deviceCode, now + 6_000, "0198f5a2-7a4c-7000-8000-000000000001")).toEqual({
    granted: false,
    error: "invalid_grant",
  });
});

test("access taken back before the program came for it gives nothing", async () => {
  const { deviceCode, userCode } = await start();
  await decide(userCode, true);
  await memory.database
    .updateTable("client_grant")
    .set({ revoked_at: new Date(now) })
    .execute();
  expect(await poll(deviceCode)).toEqual({ granted: false, error: "access_denied" });
});

test("guessing codes is slowed down", async () => {
  for (let count = 0; count < 10; count++) expect(await find("BBBB-BBBB")).toEqual({ found: false, reason: "unknown" });
  expect(await find("BBBB-BBBB")).toMatchObject({ found: false, reason: "rate-limit" });
  expect(await decide("BBBB-BBBB", true)).toMatchObject({ decided: false, reason: "rate-limit" });
  expect(await find("x".repeat(500), now + 3_600_000)).toEqual({ found: false, reason: "unknown" });
});

test("codes that expired are forgotten a day later, and what was approved stays", async () => {
  const { userCode, deviceCode } = await start();
  await decide(userCode, true);
  expect((await poll(deviceCode)).granted).toBe(true);
  expect(await pruneDeviceCodes(memory.database, { now: now + 600_001 })).toBe(0);
  expect(await pruneDeviceCodes(memory.database, { now: now + 88_000_000 })).toBe(1);
  expect(await memory.database.selectFrom("client_grant").selectAll().execute()).toHaveLength(1);
  expect(await pruneDeviceCodes(memory.database)).toBe(0);
});

test("the time is now when not given, and where it comes from may be unknown", async () => {
  const { userCode, deviceCode } = await startDeviceAuthorization(server, {
    clientId,
    scope: ["openid"],
    address: null,
    userAgent: null,
  });
  expect((await findDeviceAuthorization(server, { accountId, userCode })).found).toBe(true);
  await decideDeviceAuthorization(server, { accountId, userCode, approved: true });
  const result = await exchangeDeviceCode(memory.database, { clientId, deviceCode });
  expect(result).toMatchObject({ granted: true, refreshToken: null });
});
