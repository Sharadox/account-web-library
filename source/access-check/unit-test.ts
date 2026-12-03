import { afterEach, beforeEach, expect, test } from "vitest";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { checkAccess, pruneAccess } from "@sharadox/account-web-library/access-check";
import { syncApplication } from "@sharadox/account-web-library/application-sync";
import { grantRole } from "@sharadox/account-web-library/role-grant";
import { createSessionToken } from "@sharadox/account-web-library/session-token";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";
import { revokeClientGrant } from "@sharadox/account-web-library/token-grant";

const now = Date.parse("2026-12-03T12:00:00Z");
let memory: MemoryDatabase<AccountDatabase>;
let clientId: string;
let accountId: string;
beforeEach(async () => {
  memory = await createTestAccountDatabase();
  clientId = await createTestClient(memory.database);
  ({ accountId } = await createTestPerson(memory.database, "ana", now));
});
afterEach(() => memory.close());

const FULL = ["openid", "platform.job.read"];
const granted = async (scope = FULL) => {
  const grantId = uuidVersion7();
  const { token, hash } = createSessionToken();
  await memory.database
    .insertInto("client_grant")
    .values({ id: grantId, client_id: clientId, account_id: accountId, scope })
    .execute();
  await memory.database
    .insertInto("access_token")
    .values({
      id: uuidVersion7(),
      grant_id: grantId,
      token_hash: hash,
      scope,
      created_at: new Date(now),
      expires_at: new Date(now + 600_000),
    })
    .execute();
  return { token, grantId };
};
const check = (token: string, change: { application?: string; now?: number; resource?: string } = {}) =>
  checkAccess(memory.database, { token, application: "platform", now, ...change });
const off = { active: false };

test("says who a token acts for, through which client, and what it may do there", async () => {
  const { token, grantId } = await granted();
  expect(await check(token)).toEqual({
    active: true,
    accountId,
    ownerId: null,
    client: { id: clientId, key: "platform", trusted: true },
    grantId,
    scope: FULL,
    permissions: ["platform.job.read"],
    expiresAt: new Date(now + 600_000),
  });
});

test("an unknown, expired or revoked token is nothing", async () => {
  const { token, grantId } = await granted();
  expect(await check("unknown")).toEqual(off);
  expect(await check(token, { now: now + 600_000 })).toEqual(off);
  await memory.database
    .updateTable("client_grant")
    .set({ revoked_at: new Date(now) })
    .execute();
  expect(await check(token)).toEqual(off);
  await revokeClientGrant(memory.database, { grantId, accountId, reason: "test" });
  expect(await check(token)).toEqual(off);
});

test("a token is limited to its scope, and to the application asking", async () => {
  expect(await check((await granted(["openid"])).token)).toMatchObject({ active: true, permissions: [] });
  expect(await check((await granted()).token, { application: "shop" })).toMatchObject({
    active: true,
    permissions: [],
  });
});

test("a role taken away, or a ban, counts at once", async () => {
  const { token } = await granted();
  await syncApplication(memory.database, {
    key: "platform",
    name: "Platform",
    permissions: [{ key: "platform.job.read", description: "See jobs" }],
    roles: [
      { key: "member", name: "Member", permissions: ["platform.job.read"], default: true },
      { key: "banned", name: "Banned", permissions: [], exclusive: true },
    ],
    client: { redirectAddresses: ["https://platform.example.com/callback"] },
  });
  expect(await check(token)).toMatchObject({ permissions: ["platform.job.read"] });
  await grantRole(memory.database, { accountId, application: "platform", role: "banned", source: "ban" });
  expect(await check(token, { now: Date.now() })).toEqual(off);
  await memory.database
    .updateTable("access_token")
    .set({ expires_at: new Date(Date.now() + 600_000) })
    .execute();
  expect(await check(token, { now: Date.now(), resource: "platform:project:1" })).toMatchObject({ permissions: [] });
});

test("an agent's own token names its owner", async () => {
  const agentId = uuidVersion7();
  await memory.database.transaction().execute(async (transaction) => {
    await transaction
      .insertInto("account")
      .values({ id: agentId, kind: "agent", name: "Robot", owner_id: accountId })
      .execute();
    await transaction
      .insertInto("identifier")
      .values({ id: uuidVersion7(), value: "robot", account_id: agentId })
      .execute();
  });
  const { token, hash } = createSessionToken();
  await memory.database
    .insertInto("access_token")
    .values({
      id: uuidVersion7(),
      account_id: agentId,
      token_hash: hash,
      scope: ["platform.job.read"],
      created_at: new Date(now),
      expires_at: new Date(now + 600_000),
    })
    .execute();
  expect(await check(token)).toEqual({
    active: true,
    accountId: agentId,
    ownerId: accountId,
    client: null,
    grantId: null,
    scope: ["platform.job.read"],
    permissions: ["platform.job.read"],
    expiresAt: new Date(now + 600_000),
  });
});

test("forgets what has expired, and grants a day after they were revoked", async () => {
  const { grantId } = await granted();
  expect(await pruneAccess(memory.database, { now })).toEqual({ tokens: 0, grants: 0 });
  expect(await pruneAccess(memory.database, { now: now + 601_000 })).toEqual({ tokens: 1, grants: 0 });
  await memory.database
    .updateTable("client_grant")
    .set({ revoked_at: new Date(now) })
    .where("id", "=", grantId)
    .execute();
  expect(await pruneAccess(memory.database, { now: now + 86_400_000 })).toEqual({ tokens: 0, grants: 1 });
  expect(await pruneAccess(memory.database)).toEqual({ tokens: 0, grants: 0 });
});

test("the time is now when not given", async () => {
  const { token } = await granted();
  await memory.database
    .updateTable("access_token")
    .set({ expires_at: new Date(Date.now() + 600_000) })
    .execute();
  expect((await checkAccess(memory.database, { token, application: "platform" })).active).toBe(true);
});

test("access that outlives sign-ins is forgotten a day after nothing can use it anymore", async () => {
  const { grantId } = await granted();
  await memory.database
    .updateTable("client_grant")
    .set({ created_at: new Date(now) })
    .execute();
  const refresh = createSessionToken();
  await memory.database
    .insertInto("refresh_token")
    .values({
      id: uuidVersion7(),
      grant_id: grantId,
      token_hash: refresh.hash,
      created_at: new Date(now),
      expires_at: new Date(now + 5 * 86_400_000),
    })
    .execute();
  // Nothing but its refresh token is left, and that still works.
  expect((await pruneAccess(memory.database, { now: now + 2 * 86_400_000 })).grants).toBe(0);
  // Access tied to a sign-in stays with it.
  const later = now + 6 * 86_400_000;
  await memory.database.updateTable("client_grant").set({ session_id: uuidVersion7() }).execute();
  expect((await pruneAccess(memory.database, { now: later })).grants).toBe(0);
  await memory.database.updateTable("client_grant").set({ session_id: null }).execute();
  expect((await pruneAccess(memory.database, { now: later })).grants).toBe(1);
});
