import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { defineRule, deleteRule, listRules } from "@sharadox/account-web-library/rule";
import type { RulePunishment } from "@sharadox/account-web-library/rule/type";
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
test("public Rules carry their Punishments: none, a Ban for a time, or a permanent Ban; defining again changes them", async () => {
  const { database } = context.server;
  const define = (identifier: string, punishments: RulePunishment[]) =>
    defineRule(database, { actorAccountId: owner, applicationId, identifier, punishments });
  const spam = await define("spam", [{ type: "ban", seconds: 86_400 }]);
  if (!spam.defined) throw new Error(spam.reason);
  await define("fraud", [{ type: "ban", seconds: null }]);
  await define("Rudeness", []);
  expect(await listRules(database, { applicationId })).toEqual([
    { id: expect.any(String), identifier: "fraud", punishments: [{ type: "ban", seconds: null }] },
    { id: expect.any(String), identifier: "Rudeness", punishments: [] },
    { id: spam.ruleId, identifier: "spam", punishments: [{ type: "ban", seconds: 86_400 }] },
  ]);
  expect(await define("SPAM", [])).toEqual({ defined: true, ruleId: spam.ruleId });
  await define("rudeness", [{ type: "ban", seconds: 60 }]);
  await define("fraud", [{ type: "ban", seconds: 120 }]);
  expect(
    (await listRules(database, { applicationId })).map(({ identifier, punishments }) => [identifier, punishments]),
  ).toEqual([
    ["fraud", [{ type: "ban", seconds: 120 }]],
    ["rudeness", [{ type: "ban", seconds: 60 }]],
    ["SPAM", []],
  ]);
  expect(await deleteRule(database, { actorAccountId: owner, applicationId, identifier: "Spam" })).toEqual({
    deleted: true,
  });
  expect(await deleteRule(database, { actorAccountId: owner, applicationId, identifier: "spam" })).toEqual({
    deleted: false,
    reason: "none",
  });
});

test("refuses anyone but the owner, bad identifiers, bad durations and a type twice", async () => {
  const { database } = context.server;
  const other = (await createTestAccount(database, "bea")).accountId;
  expect(
    await defineRule(database, { actorAccountId: other, applicationId, identifier: "spam", punishments: [] }),
  ).toEqual({
    defined: false,
    reason: "owner",
  });
  expect(
    await defineRule(database, { actorAccountId: owner, applicationId, identifier: " no", punishments: [] }),
  ).toEqual({
    defined: false,
    reason: "defined-identifier-invalid",
  });
  for (const seconds of [0, -1, 1.5, 2 ** 31])
    expect(
      await defineRule(database, {
        actorAccountId: owner,
        applicationId,
        identifier: "spam",
        punishments: [{ type: "ban", seconds }],
      }),
    ).toEqual({ defined: false, reason: "ban-invalid" });
  expect(
    await defineRule(database, {
      actorAccountId: owner,
      applicationId,
      identifier: "spam",
      punishments: [
        { type: "ban", seconds: 60 },
        { type: "ban", seconds: null },
      ],
    }),
  ).toEqual({ defined: false, reason: "punishment-invalid" });
  expect(await deleteRule(database, { actorAccountId: other, applicationId, identifier: "spam" })).toEqual({
    deleted: false,
    reason: "owner",
  });
});
