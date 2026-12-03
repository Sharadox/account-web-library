import { generateKeyPairSync } from "node:crypto";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { addAgentKey, createAgent } from "@sharadox/account-web-library/agent-account";
import { createApiKey } from "@sharadox/account-web-library/api-key";
import { exportAccount } from "@sharadox/account-web-library/account-export";
import { signIn } from "@sharadox/account-web-library/account-sign-in";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";
import { createTestPerson } from "@sharadox/account-web-library/test-person";

let memory: MemoryDatabase<AccountDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("gives everything stored about the account, and no secrets", async () => {
  const { accountId, contactId } = await createTestPerson(memory.database, "ana", 1_000);
  await signIn(memory.database, { accountId, userAgent: "Phone", now: 2_000 });
  const data = await exportAccount(memory.database, { accountId, now: 3_000 });
  expect(data).toMatchObject({
    exportedAt: new Date(3_000).toISOString(),
    account: {
      id: accountId,
      kind: "person",
      name: "ana",
      identifier: "ana",
      createdAt: new Date(1_000).toISOString(),
    },
    contacts: [{ id: contactId, kind: "email", value: "ana@example.com", signIn: true }],
    picture: null,
    secondFactor: { authenticatorApp: false, recoveryCodesLeft: 0 },
    sessions: [{ userAgent: "Phone", signedInAt: new Date(2_000).toISOString() }],
  });
  expect(data!.activity.map(({ action }) => action)).toEqual(["session.signed-in", "account.created"]);
  expect(JSON.stringify(data)).not.toMatch(/token|hash|secret_ciphertext/);
});

test("is undefined for an account that doesn't exist", async () => {
  expect(await exportAccount(memory.database, { accountId: "0198f5a2-7a4c-7000-8000-000000000009" })).toBeUndefined();
});

test("includes the picture and contacts not yet verified", async () => {
  const { accountId } = await createTestPerson(memory.database, "ana", 1_000);
  const { addContact } = await import("@sharadox/account-web-library/contact-addition");
  await addContact(memory.database, { accountId, contact: { kind: "email", value: "new@example.com" }, now: 2_000 });
  const pictureId = "0198f5a2-7a4c-7000-8000-00000000000a";
  await memory.database
    .insertInto("account_picture")
    .values({
      id: pictureId,
      account_id: accountId,
      content_type: "image/webp",
      byte_size: 3,
      width: 2,
      height: 1,
      created_at: new Date(3_000),
    })
    .execute();
  const data = await exportAccount(memory.database, { accountId });
  expect(data!.picture).toEqual({ id: pictureId, width: 2, height: 1, createdAt: new Date(3_000).toISOString() });
  expect(data!.contacts.map(({ verifiedAt }) => verifiedAt)).toEqual([new Date(1_000).toISOString(), null]);
});

test("includes the applications, agents and keys, never a key itself", async () => {
  const { accountId } = await createTestPerson(memory.database, "ana", 1_000);
  const clientId = await createTestClient(memory.database);
  const now = Date.parse("2026-12-03T12:00:00Z");
  const made = await createApiKey(memory.database, {
    accountId,
    name: "Reports",
    scope: ["platform.job.read"],
    days: 30,
    prefix: "lpd_key_",
    now,
  });
  if (!made.created) throw new Error(made.reason);
  const agent = await createAgent(memory.database, {
    ownerId: accountId,
    name: "Planner",
    identifier: "planner",
    now,
  });
  if (!agent.created) throw new Error(agent.reason);
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  await addAgentKey(memory.database, {
    ownerId: accountId,
    agentId: agent.agentId,
    name: "Server",
    publicKey: publicKey.export({ format: "jwk" }),
    now,
  });
  await memory.database
    .insertInto("client_grant")
    .values({
      id: uuidVersion7({ now }),
      client_id: clientId,
      account_id: accountId,
      scope: ["openid"],
      created_at: new Date(now),
    })
    .execute();
  const data = await exportAccount(memory.database, { accountId, now });
  const at = new Date(now).toISOString();
  expect(data).toMatchObject({
    applications: [{ name: "Platform", scope: ["openid"], createdAt: at, lastUsedAt: null }],
    agents: [
      {
        name: "Planner",
        identifier: "planner",
        createdAt: at,
        keys: [{ name: "Server", createdAt: at, lastUsedAt: null }],
      },
    ],
    apiKeys: [{ name: "Reports", scope: ["platform.job.read"], createdAt: at, lastUsedAt: null }],
  });
  expect(JSON.stringify(data)).not.toContain(made.key);
});
