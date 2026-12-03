import { afterEach, beforeEach, expect, test } from "vitest";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { disconnectApplication, listConnectedApplications } from "@sharadox/account-web-library/connected-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";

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

const connect = async (scope: string[], revoked = false) => {
  const id = uuidVersion7({ now });
  await memory.database
    .insertInto("client_grant")
    .values({
      id,
      client_id: clientId,
      account_id: accountId,
      scope,
      created_at: new Date(now),
      revoked_at: revoked ? new Date(now) : null,
    })
    .execute();
  return id;
};

test("lists what has access now, with what each may do", async () => {
  const id = await connect(["openid", "platform.job.read"]);
  await connect(["openid"], true);
  expect(await listConnectedApplications(memory.database, { accountId })).toEqual([
    {
      id,
      client: { name: "Platform", trusted: true },
      scope: ["openid", "platform.job.read"],
      createdAt: new Date(now),
      lastUsedAt: null,
      endsWithSignIn: false,
    },
  ]);
});

test("the person takes access back, only their own", async () => {
  const grantId = await connect(["openid"]);
  const { accountId: other } = await createTestPerson(memory.database, "rui", now);
  expect(await disconnectApplication(memory.database, { accountId: other, grantId, now })).toEqual({
    disconnected: false,
  });
  expect(await disconnectApplication(memory.database, { accountId, grantId, now })).toEqual({ disconnected: true });
  expect(await disconnectApplication(memory.database, { accountId, grantId })).toEqual({ disconnected: false });
  expect(await listConnectedApplications(memory.database, { accountId })).toEqual([]);
});
