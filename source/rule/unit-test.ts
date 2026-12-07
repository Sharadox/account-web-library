import { afterEach, beforeEach, expect, test } from "vitest";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import { createApplication } from "@sharadox/account-web-library/application";
import { createPunishment } from "@sharadox/account-web-library/punishment";
import {
  defineRule,
  deleteRule,
  deleteRulePunishment,
  listRules,
  setRulePunishment,
} from "@sharadox/account-web-library/rule";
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
  for (const identifier of ["ban", "mute"])
    await createPunishment(context.server.database, { actorAccountId: owner, applicationId, identifier });
});
afterEach(() => context.close());

test("public Rules carry Punishments, each for a time or permanently; defining again with them sets them exactly", async () => {
  const { database } = context.server;
  const define = (identifier: string, punishments?: RulePunishment[]) =>
    defineRule(database, { actorAccountId: owner, applicationId, identifier, ...(punishments ? { punishments } : {}) });
  const spam = await define("spam", [{ identifier: "BAN", seconds: 86_400 }]);
  if (!spam.defined) throw new Error(spam.reason);
  await define("fraud", [
    { identifier: "mute", seconds: 60 },
    { identifier: "ban", seconds: null },
  ]);
  await define("Rudeness");
  expect((await listRules(database, { applicationId })).items).toEqual([
    {
      id: expect.any(String),
      identifier: "fraud",
      punishments: [
        { identifier: "ban", seconds: null },
        { identifier: "mute", seconds: 60 },
      ],
    },
    { id: expect.any(String), identifier: "Rudeness", punishments: [] },
    { id: spam.ruleId, identifier: "spam", punishments: [{ identifier: "ban", seconds: 86_400 }] },
  ]);
  // Without punishments the Rule keeps its own; with them, exactly those.
  expect(await define("SPAM")).toEqual({ defined: true, ruleId: spam.ruleId });
  await define("fraud", [{ identifier: "ban", seconds: 120 }]);
  await define("rudeness", []);
  expect(
    (await listRules(database, { applicationId })).items.map(({ identifier, punishments }) => [
      identifier,
      punishments,
    ]),
  ).toEqual([
    ["fraud", [{ identifier: "ban", seconds: 120 }]],
    ["rudeness", []],
    ["SPAM", [{ identifier: "ban", seconds: 86_400 }]],
  ]);
  expect(await readPagesOfOne((page) => listRules(database, { applicationId, ...page }))).toEqual(
    (await listRules(database, { applicationId })).items,
  );
  expect(await deleteRule(database, { actorAccountId: owner, applicationId, identifier: "Spam" })).toEqual({
    deleted: true,
  });
  expect(await deleteRule(database, { actorAccountId: owner, applicationId, identifier: "spam" })).toEqual({
    deleted: false,
    reason: "none",
  });
});

test("one link at a time: carry a Punishment, change its duration, stop carrying it", async () => {
  const { database } = context.server;
  const actor = { actorAccountId: owner, applicationId };
  await defineRule(database, { ...actor, identifier: "spam" });
  const link = { ...actor, ruleIdentifier: "spam", punishmentIdentifier: "mute" };
  expect(await setRulePunishment(database, { ...link, seconds: null })).toEqual({ set: true });
  expect((await listRules(database, { applicationId })).items[0]!.punishments).toEqual([
    { identifier: "mute", seconds: null },
  ]);
  await setRulePunishment(database, { ...link, seconds: 30 });
  await setRulePunishment(database, { ...link, seconds: 90 });
  expect((await listRules(database, { applicationId })).items[0]!.punishments).toEqual([
    { identifier: "mute", seconds: 90 },
  ]);
  await setRulePunishment(database, { ...link, seconds: null });
  expect((await listRules(database, { applicationId })).items[0]!.punishments).toEqual([
    { identifier: "mute", seconds: null },
  ]);
  expect(await setRulePunishment(database, { ...link, seconds: 0 })).toEqual({
    set: false,
    reason: "duration-invalid",
  });
  expect(await setRulePunishment(database, { ...link, punishmentIdentifier: "none", seconds: null })).toEqual({
    set: false,
    reason: "none",
  });
  expect(await deleteRulePunishment(database, link)).toEqual({ deleted: true });
  expect(await deleteRulePunishment(database, link)).toEqual({ deleted: false, reason: "none" });
  expect(await deleteRulePunishment(database, { ...link, ruleIdentifier: "none" })).toEqual({
    deleted: false,
    reason: "none",
  });
  const other = (await createTestAccount(database, "bea")).accountId;
  expect(await setRulePunishment(database, { ...link, actorAccountId: other, seconds: null })).toEqual({
    set: false,
    reason: "owner",
  });
  expect(await deleteRulePunishment(database, { ...link, actorAccountId: other })).toEqual({
    deleted: false,
    reason: "owner",
  });
});

test("refuses anyone but the owner, bad identifiers, bad durations, a Punishment twice or unknown", async () => {
  const { database } = context.server;
  const other = (await createTestAccount(database, "bea")).accountId;
  const actor = { actorAccountId: owner, applicationId };
  expect(await defineRule(database, { actorAccountId: other, applicationId, identifier: "spam" })).toEqual({
    defined: false,
    reason: "owner",
  });
  expect(await defineRule(database, { ...actor, identifier: " no" })).toEqual({
    defined: false,
    reason: "defined-identifier-invalid",
  });
  for (const seconds of [0, -1, 1.5, 2 ** 31])
    expect(
      await defineRule(database, { ...actor, identifier: "spam", punishments: [{ identifier: "ban", seconds }] }),
    ).toEqual({
      defined: false,
      reason: "duration-invalid",
    });
  for (const punishments of [
    [
      { identifier: "ban", seconds: 60 },
      { identifier: "Ban", seconds: null },
    ],
    [{ identifier: "jail", seconds: null }],
  ])
    expect(await defineRule(database, { ...actor, identifier: "spam", punishments })).toEqual({
      defined: false,
      reason: "punishment-invalid",
    });
  expect(await deleteRule(database, { actorAccountId: other, applicationId, identifier: "spam" })).toEqual({
    deleted: false,
    reason: "owner",
  });
});
