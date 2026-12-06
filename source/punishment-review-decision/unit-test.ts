import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { banState } from "@sharadox/account-web-library/ban-state";
import { issuePunishment } from "@sharadox/account-web-library/punishment-issue";
import { requestPunishmentReview } from "@sharadox/account-web-library/punishment-review";
import { decidePunishmentReview } from "@sharadox/account-web-library/punishment-review-decision";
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
  const created = await createApplication(database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  const rule = await defineRule(database, {
    actorAccountId: owner,
    applicationId: created.applicationId,
    identifier: "spam",
    punishments: [{ type: "ban", seconds: null }],
  });
  if (!rule.defined) throw new Error(rule.reason);
  const issued = await issuePunishment(database, { actorAccountId: owner, ruleId: rule.ruleId, accountId: ana });
  if (!issued.issued) throw new Error(issued.reason);
  const review = await requestPunishmentReview(database, {
    accountId: ana,
    punishmentId: issued.punishments[0]!.punishmentId,
    statement: "Mistake.",
  });
  if (!review.requested) throw new Error(review.reason);
  reviewId = review.punishmentReviewId;
});
afterEach(() => context.close());

test("upheld keeps the Punishment and records the decision, once", async () => {
  const { database } = context.server;
  expect(
    await decidePunishmentReview(database, {
      actorAccountId: owner,
      punishmentReviewId: reviewId,
      outcome: "upheld",
      now: 5_000,
    }),
  ).toEqual({
    decided: true,
  });
  expect(
    await database
      .selectFrom("punishment_review_decision")
      .innerJoin(
        "punishment_review_outcome",
        "punishment_review_outcome.id",
        "punishment_review_decision.punishment_review_outcome_id",
      )
      .select(["punishment_review_outcome.identifier as outcome", "decided_at"])
      .execute(),
  ).toEqual([{ outcome: "upheld", decided_at: new Date(5_000) }]);
  expect((await banState(database, { accountId: ana })).banned).toBe(true);
  expect(
    await decidePunishmentReview(database, { actorAccountId: owner, punishmentReviewId: reviewId, outcome: "lifted" }),
  ).toEqual({
    decided: false,
    reason: "decided",
  });
});

test("lifted deletes the Punishment, its reviews with it", async () => {
  const { database } = context.server;
  expect(
    await decidePunishmentReview(database, { actorAccountId: owner, punishmentReviewId: reviewId, outcome: "lifted" }),
  ).toEqual({ decided: true });
  expect(await banState(database, { accountId: ana })).toEqual({ banned: false });
  expect(await database.selectFrom("punishment_review").select("id").execute()).toEqual([]);
});

test("only the owner of the Rule's Application decides; unknown reviews are refused", async () => {
  const { database } = context.server;
  expect(
    await decidePunishmentReview(database, { actorAccountId: ana, punishmentReviewId: reviewId, outcome: "lifted" }),
  ).toEqual({
    decided: false,
    reason: "owner",
  });
  expect(
    await decidePunishmentReview(database, { actorAccountId: owner, punishmentReviewId: "junk", outcome: "lifted" }),
  ).toEqual({
    decided: false,
    reason: "none",
  });
  expect(
    await decidePunishmentReview(database, {
      actorAccountId: owner,
      punishmentReviewId: "0193a1b2-0000-7000-8000-000000000000",
      outcome: "lifted",
    }),
  ).toEqual({ decided: false, reason: "none" });
});
