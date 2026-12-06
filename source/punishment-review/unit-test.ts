import { findKindId } from "@sharadox/account-web-library/kind";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { issuePunishment } from "@sharadox/account-web-library/punishment-issue";
import { listPunishmentReviews, requestPunishmentReview } from "@sharadox/account-web-library/punishment-review";
import { defineRule } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let ana: string;
let punishmentId: string;
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  owner = (await createTestAccount(database, "owner")).accountId;
  ana = (await createTestAccount(database, "ana")).accountId;
  const created = await createApplication(database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  const rule = await defineRule(database, {
    actorAccountId: owner,
    applicationId: created.applicationId,
    identifier: "spam",
    punishments: [{ type: "ban", seconds: null }],
  });
  if (!rule.defined) throw new Error(rule.reason);
  const issued = await issuePunishment(context.server, { actorAccountId: owner, ruleId: rule.ruleId, accountId: ana });
  if (!issued.issued) throw new Error(issued.reason);
  punishmentId = issued.punishments[0]!.punishmentId;
});
afterEach(() => context.close());

test("an account asks for at most two Punishment Reviews; the owner lists them, those still to decide first", async () => {
  const { database } = context.server;
  const first = await requestPunishmentReview(database, {
    accountId: ana,
    punishmentId,
    statement: "  It was a mistake. ",
    now: 1_000,
  });
  expect(first).toEqual({ requested: true, punishmentReviewId: expect.any(String) });
  if (!first.requested) throw new Error(first.reason);
  await database
    .insertInto("punishment_review_decision")
    .values({
      punishment_review_id: first.punishmentReviewId,
      punishment_review_outcome_id: (await findKindId(database, "punishment_review_outcome", "upheld"))!,
      decided_at: new Date(1_500),
    })
    .execute();
  const second = await requestPunishmentReview(database, {
    accountId: ana,
    punishmentId,
    statement: "Please look again.",
    now: 2_000,
  });
  if (!second.requested) throw new Error(second.reason);
  expect(await requestPunishmentReview(database, { accountId: ana, punishmentId, statement: "Third." })).toEqual({
    requested: false,
    reason: "limit",
  });
  expect(await listPunishmentReviews(database, { actorAccountId: owner })).toEqual([
    {
      id: second.punishmentReviewId,
      punishmentId,
      applicationIdentifier: "shop",
      ruleIdentifier: "spam",
      identifier: "ana",
      statement: "Please look again.",
      createdAt: new Date(2_000),
      decision: null,
    },
    {
      id: first.punishmentReviewId,
      punishmentId,
      applicationIdentifier: "shop",
      ruleIdentifier: "spam",
      identifier: "ana",
      statement: "It was a mistake.",
      createdAt: new Date(1_000),
      decision: { outcome: "upheld", decidedAt: new Date(1_500) },
    },
  ]);
  expect(await listPunishmentReviews(database, { actorAccountId: ana })).toEqual([]);
});

test("only for the account's own active Punishment, with a statement of 1 to 2000 characters", async () => {
  const { database } = context.server;
  const bea = (await createTestAccount(database, "bea")).accountId;
  expect(await requestPunishmentReview(database, { accountId: bea, punishmentId, statement: "Mine?" })).toEqual({
    requested: false,
    reason: "none",
  });
  expect(await requestPunishmentReview(database, { accountId: ana, punishmentId, statement: "   " })).toEqual({
    requested: false,
    reason: "statement",
  });
  expect(
    await requestPunishmentReview(database, { accountId: ana, punishmentId, statement: "a".repeat(2001) }),
  ).toEqual({
    requested: false,
    reason: "statement",
  });
  expect(
    (await requestPunishmentReview(database, { accountId: ana, punishmentId, statement: "a".repeat(2000) })).requested,
  ).toBe(true);
});
