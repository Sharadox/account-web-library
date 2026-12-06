import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { issuePenalty } from "@sharadox/account-web-library/penalty-issue";
import { listPenaltyReviews, requestPenaltyReview } from "@sharadox/account-web-library/penalty-review";
import { defineRule } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let ana: string;
let penaltyId: string;
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  owner = (await createTestAccount(database, "owner")).accountId;
  ana = (await createTestAccount(database, "ana")).accountId;
  const created = await createApplication(database, { ownerAccountId: owner, key: "shop" });
  if (!created.created) throw new Error(created.reason);
  const rule = await defineRule(database, {
    actorAccountId: owner,
    applicationId: created.applicationId,
    key: "spam",
    banSeconds: null,
  });
  if (!rule.defined) throw new Error(rule.reason);
  const issued = await issuePenalty(database, { actorAccountId: owner, ruleId: rule.ruleId, accountId: ana });
  if (!issued.issued) throw new Error(issued.reason);
  penaltyId = issued.penaltyId;
});
afterEach(() => context.close());

test("an account asks for at most two Penalty Reviews; the owner lists them, those still to decide first", async () => {
  const { database } = context.server;
  const first = await requestPenaltyReview(database, {
    accountId: ana,
    penaltyId,
    statement: "  It was a mistake. ",
    now: 1_000,
  });
  expect(first).toEqual({ requested: true, penaltyReviewId: expect.any(String) });
  if (!first.requested) throw new Error(first.reason);
  await database
    .insertInto("penalty_review_decision")
    .values({ penalty_review_id: first.penaltyReviewId, outcome: "upheld", decided_at: new Date(1_500) })
    .execute();
  const second = await requestPenaltyReview(database, {
    accountId: ana,
    penaltyId,
    statement: "Please look again.",
    now: 2_000,
  });
  if (!second.requested) throw new Error(second.reason);
  expect(await requestPenaltyReview(database, { accountId: ana, penaltyId, statement: "Third." })).toEqual({
    requested: false,
    reason: "limit",
  });
  expect(await listPenaltyReviews(database, { actorAccountId: owner })).toEqual([
    {
      id: second.penaltyReviewId,
      penaltyId,
      applicationKey: "shop",
      ruleKey: "spam",
      identifier: "ana",
      statement: "Please look again.",
      createdAt: new Date(2_000),
      decision: null,
    },
    {
      id: first.penaltyReviewId,
      penaltyId,
      applicationKey: "shop",
      ruleKey: "spam",
      identifier: "ana",
      statement: "It was a mistake.",
      createdAt: new Date(1_000),
      decision: { outcome: "upheld", decidedAt: new Date(1_500) },
    },
  ]);
  expect(await listPenaltyReviews(database, { actorAccountId: ana })).toEqual([]);
});

test("only for the account's own active Penalty, with a statement of 1 to 2000 characters", async () => {
  const { database } = context.server;
  const bea = (await createTestAccount(database, "bea")).accountId;
  expect(await requestPenaltyReview(database, { accountId: bea, penaltyId, statement: "Mine?" })).toEqual({
    requested: false,
    reason: "none",
  });
  expect(await requestPenaltyReview(database, { accountId: ana, penaltyId, statement: "   " })).toEqual({
    requested: false,
    reason: "statement",
  });
  expect(await requestPenaltyReview(database, { accountId: ana, penaltyId, statement: "a".repeat(2001) })).toEqual({
    requested: false,
    reason: "statement",
  });
  expect(
    (await requestPenaltyReview(database, { accountId: ana, penaltyId, statement: "a".repeat(2000) })).requested,
  ).toBe(true);
});
