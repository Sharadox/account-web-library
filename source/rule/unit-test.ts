import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { defineRule, deleteRule, listRules } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let applicationId: string;
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "ana")).accountId;
  const created = await createApplication(context.server.database, { ownerAccountId: owner, key: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
});
afterEach(() => context.close());

test("public Rules with their Penalty: not a Ban, a Ban for a time, or a permanent Ban; defining again changes it", async () => {
  const { database } = context.server;
  const spam = await defineRule(database, { actorAccountId: owner, applicationId, key: "spam", banSeconds: 86_400 });
  if (!spam.defined) throw new Error(spam.reason);
  await defineRule(database, { actorAccountId: owner, applicationId, key: "fraud", banSeconds: null });
  await defineRule(database, { actorAccountId: owner, applicationId, key: "rudeness" });
  expect(await listRules(database, { applicationId })).toEqual([
    { id: expect.any(String), key: "fraud", ban: { seconds: null } },
    { id: expect.any(String), key: "rudeness", ban: null },
    { id: spam.ruleId, key: "spam", ban: { seconds: 86_400 } },
  ]);
  expect(await defineRule(database, { actorAccountId: owner, applicationId, key: "spam" })).toEqual({
    defined: true,
    ruleId: spam.ruleId,
  });
  await defineRule(database, { actorAccountId: owner, applicationId, key: "rudeness", banSeconds: 60 });
  await defineRule(database, { actorAccountId: owner, applicationId, key: "fraud", banSeconds: 120 });
  expect((await listRules(database, { applicationId })).map(({ key, ban }) => [key, ban])).toEqual([
    ["fraud", { seconds: 120 }],
    ["rudeness", { seconds: 60 }],
    ["spam", null],
  ]);
  expect(await deleteRule(database, { actorAccountId: owner, applicationId, key: "spam" })).toEqual({ deleted: true });
  expect(await deleteRule(database, { actorAccountId: owner, applicationId, key: "spam" })).toEqual({
    deleted: false,
    reason: "none",
  });
});

test("refuses anyone but the owner, bad keys and bad durations", async () => {
  const { database } = context.server;
  const other = (await createTestAccount(database, "bea")).accountId;
  expect(await defineRule(database, { actorAccountId: other, applicationId, key: "spam" })).toEqual({
    defined: false,
    reason: "owner",
  });
  expect(await defineRule(database, { actorAccountId: owner, applicationId, key: "No" })).toEqual({
    defined: false,
    reason: "key-invalid",
  });
  for (const banSeconds of [0, -1, 1.5, 2 ** 31])
    expect(await defineRule(database, { actorAccountId: owner, applicationId, key: "spam", banSeconds })).toEqual({
      defined: false,
      reason: "ban-invalid",
    });
  expect(await deleteRule(database, { actorAccountId: other, applicationId, key: "spam" })).toEqual({
    deleted: false,
    reason: "owner",
  });
});
