import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import {
  createApplicationSecret,
  hashApplicationSecret,
  removeApplicationSecret,
  verifyApplicationSecret,
} from "@sharadox/account-web-library/application-secret";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let applicationId: string;
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "ana")).accountId;
  const created = await createApplication(context.server.database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
});
afterEach(() => context.close());

test("a secret shown once, stored as a hash; a new one replaces it; removed, the application is public", async () => {
  const { database } = context.server;
  expect(await verifyApplicationSecret(database, { applicationId, secret: "anything" })).toBe("absent");
  const first = await createApplicationSecret(database, { actorAccountId: owner, applicationId });
  if (!first.created) throw new Error(first.reason);
  expect(first.secret).toMatch(/^[\w-]{43}$/);
  const stored = await database.selectFrom("application_secret").select("secret_hash").executeTakeFirstOrThrow();
  expect(stored.secret_hash).not.toContain(first.secret);
  expect(stored.secret_hash).toBe(hashApplicationSecret(first.secret));
  expect(await verifyApplicationSecret(database, { applicationId, secret: first.secret })).toBe("valid");
  const second = await createApplicationSecret(database, { actorAccountId: owner, applicationId });
  if (!second.created) throw new Error(second.reason);
  expect(await verifyApplicationSecret(database, { applicationId, secret: first.secret })).toBe("invalid");
  expect(await verifyApplicationSecret(database, { applicationId, secret: second.secret })).toBe("valid");
  expect(await removeApplicationSecret(database, { actorAccountId: owner, applicationId })).toEqual({ removed: true });
  expect(await verifyApplicationSecret(database, { applicationId, secret: second.secret })).toBe("absent");
});

test("only the owner manages the secret", async () => {
  const { database } = context.server;
  const other = (await createTestAccount(database, "bea")).accountId;
  expect(await createApplicationSecret(database, { actorAccountId: other, applicationId })).toEqual({
    created: false,
    reason: "owner",
  });
  expect(await removeApplicationSecret(database, { actorAccountId: other, applicationId })).toEqual({
    removed: false,
    reason: "owner",
  });
});
