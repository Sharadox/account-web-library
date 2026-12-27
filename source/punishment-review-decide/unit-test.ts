import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { activeIssuedPunishments } from "@sharadox/account-web-library/punishment-list";
import { issuePunishment } from "@sharadox/account-web-library/punishment-issue";
import { requestPunishmentReview } from "@sharadox/account-web-library/punishment-review";
import { decidePunishmentReview } from "@sharadox/account-web-library/punishment-review-decide";
import { addPunishmentRole, createPunishment } from "@sharadox/account-web-library/punishment";
import { createRole } from "@sharadox/account-web-library/role";
import { defineRule } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let shopId: string;
let owner: string;
let ana: string;
let reviewId: string;
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  owner = (await createTestAccount(database, "owner")).accountId;
  ana = (await createTestAccount(database, "ana")).accountId;
  await setUpAccountApplication(context.server, { ownerAccountId: owner });
  const created = await createApplication(database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  shopId = created.applicationId;
  const actor = { actorAccountId: owner, applicationId: shopId };
  await createPunishment(database, { ...actor, identifier: "ban" });
  await createRole(database, { ...actor, identifier: "ban" });
  await addPunishmentRole(database, { ...actor, punishmentIdentifier: "ban", roleIdentifier: "ban" });
  const rule = await defineRule(database, {
    actorAccountId: owner,
    applicationId: created.applicationId,
    identifier: "spam",
    punishments: [{ identifier: "ban", seconds: null }],
  });
  if (!rule.defined) throw new Error(rule.reason);
  const issued = await issuePunishment(context.server, { actorAccountId: owner, ruleId: rule.ruleId, accountId: ana });
  if (!issued.issued) throw new Error(issued.reason);
  const review = await requestPunishmentReview(database, {
    keyring,
    accountId: ana,
    issuedPunishmentId: issued.punishments[0]!.issuedPunishmentId,
    statement: "Mistake.",
  });
  if (!review.requested) throw new Error(review.reason);
  reviewId = review.punishmentReviewId;
});
afterEach(() => context.close());

test("upheld keeps the Punishment and records the decision, once", async () => {
  const { database } = context.server;
  expect(
    await decidePunishmentReview(context.server, {
      actorAccountId: owner,
      punishmentReviewId: reviewId,
      outcome: "upheld",
      now: 5_000,
    }),
  ).toEqual({
    decided: true,
    deliver: expect.any(Function),
  });
  expect(
    await database
      .selectFrom("punishment_review_decision")
      .innerJoin(
        "punishment_review_decision_upheld",
        "punishment_review_decision_upheld.punishment_review_decision_id",
        "punishment_review_decision.id",
      )
      .select(["punishment_review_decision.created_at", "punishment_review_decision_upheld.created_at as upheld_at"])
      .execute(),
  ).toEqual([{ created_at: new Date(5_000), upheld_at: new Date(5_000) }]);
  expect((await activeIssuedPunishments(database, { accountId: ana, applicationId: shopId })).length > 0).toBe(true);
  expect(
    await decidePunishmentReview(context.server, {
      actorAccountId: owner,
      punishmentReviewId: reviewId,
      outcome: "lifted",
    }),
  ).toEqual({
    decided: false,
    reason: "decided",
  });
});

test("lifted deletes the Punishment, its reviews with it; the account is told either way", async () => {
  const { database } = context.server;
  const decided = await decidePunishmentReview(context.server, {
    actorAccountId: owner,
    punishmentReviewId: reviewId,
    outcome: "lifted",
  });
  expect(decided).toEqual({ decided: true, deliver: expect.any(Function) });
  if (!decided.decided) throw new Error(decided.reason);
  await decided.deliver();
  expect(context.communications.map(({ address, content }) => ({ address, content }))).toEqual([
    {
      address: "ana@example.com",
      content: { type: "punishment-review-decided", application: "shop", outcome: "lifted" },
    },
  ]);
  expect(await database.selectFrom("application_communication").select("account_id").execute()).toEqual([
    { account_id: ana },
  ]);
  expect(await activeIssuedPunishments(database, { accountId: ana, applicationId: shopId })).toEqual([]);
  expect(await database.selectFrom("punishment_review").select("id").execute()).toEqual([]);
});

test("only the owner of the Rule's Application decides; unknown reviews are refused", async () => {
  expect(
    await decidePunishmentReview(context.server, {
      actorAccountId: ana,
      punishmentReviewId: reviewId,
      outcome: "lifted",
    }),
  ).toEqual({
    decided: false,
    reason: "owner",
  });
  expect(
    await decidePunishmentReview(context.server, {
      actorAccountId: owner,
      punishmentReviewId: "junk",
      outcome: "lifted",
    }),
  ).toEqual({
    decided: false,
    reason: "none",
  });
  expect(
    await decidePunishmentReview(context.server, {
      actorAccountId: owner,
      punishmentReviewId: "0193a1b2-0000-7000-8000-000000000000",
      outcome: "lifted",
    }),
  ).toEqual({ decided: false, reason: "none" });
});

test("an account deleted before the decision isn't told", async () => {
  const { database } = context.server;
  await database.deleteFrom("account").where("id", "=", ana).execute();
  const decided = await decidePunishmentReview(context.server, {
    actorAccountId: owner,
    punishmentReviewId: reviewId,
    outcome: "lifted",
  });
  if (!decided.decided) throw new Error(decided.reason);
  await decided.deliver();
  expect(context.communications).toEqual([]);
});
