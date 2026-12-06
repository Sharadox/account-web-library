import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { banState } from "@sharadox/account-web-library/ban-state";
import { issuePenalty } from "@sharadox/account-web-library/penalty-issue";
import { requestPenaltyReview } from "@sharadox/account-web-library/penalty-review";
import { decidePenaltyReview } from "@sharadox/account-web-library/penalty-review-decision";
import { defineRule } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let ana: string;
let reviewId: string;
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
  const review = await requestPenaltyReview(database, {
    accountId: ana,
    penaltyId: issued.penaltyId,
    statement: "Mistake.",
  });
  if (!review.requested) throw new Error(review.reason);
  reviewId = review.penaltyReviewId;
});
afterEach(() => context.close());

test("upheld keeps the Penalty and records the decision, once", async () => {
  const { database } = context.server;
  expect(
    await decidePenaltyReview(database, {
      actorAccountId: owner,
      penaltyReviewId: reviewId,
      outcome: "upheld",
      now: 5_000,
    }),
  ).toEqual({
    decided: true,
  });
  expect(await database.selectFrom("penalty_review_decision").select(["outcome", "decided_at"]).execute()).toEqual([
    { outcome: "upheld", decided_at: new Date(5_000) },
  ]);
  expect((await banState(database, { accountId: ana })).banned).toBe(true);
  expect(
    await decidePenaltyReview(database, { actorAccountId: owner, penaltyReviewId: reviewId, outcome: "lifted" }),
  ).toEqual({
    decided: false,
    reason: "decided",
  });
});

test("lifted deletes the Penalty, its reviews with it", async () => {
  const { database } = context.server;
  expect(
    await decidePenaltyReview(database, { actorAccountId: owner, penaltyReviewId: reviewId, outcome: "lifted" }),
  ).toEqual({ decided: true });
  expect(await banState(database, { accountId: ana })).toEqual({ banned: false });
  expect(await database.selectFrom("penalty_review").select("id").execute()).toEqual([]);
});

test("only the owner of the Rule's Application decides; unknown reviews are refused", async () => {
  const { database } = context.server;
  expect(
    await decidePenaltyReview(database, { actorAccountId: ana, penaltyReviewId: reviewId, outcome: "lifted" }),
  ).toEqual({
    decided: false,
    reason: "owner",
  });
  expect(
    await decidePenaltyReview(database, { actorAccountId: owner, penaltyReviewId: "junk", outcome: "lifted" }),
  ).toEqual({
    decided: false,
    reason: "none",
  });
  expect(
    await decidePenaltyReview(database, {
      actorAccountId: owner,
      penaltyReviewId: "0193a1b2-0000-7000-8000-000000000000",
      outcome: "lifted",
    }),
  ).toEqual({ decided: false, reason: "none" });
});
