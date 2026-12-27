import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { issuePunishment } from "@sharadox/account-web-library/punishment-issue";
import { listPunishmentReviews, requestPunishmentReview } from "@sharadox/account-web-library/punishment-review";
import { addPunishmentRole, createPunishment } from "@sharadox/account-web-library/punishment";
import { createRole } from "@sharadox/account-web-library/role";
import { defineRule } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let shopId: string;
let owner: string;
let ana: string;
let issuedPunishmentId: string;
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  owner = (await createTestAccount(database, "owner")).accountId;
  ana = (await createTestAccount(database, "ana")).accountId;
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
  issuedPunishmentId = issued.punishments[0]!.issuedPunishmentId;
});
afterEach(() => context.close());

test("an account asks for at most two Punishment Reviews; the owner lists them, those still to decide first", async () => {
  const { database } = context.server;
  const first = await requestPunishmentReview(database, {
    keyring,
    accountId: ana,
    issuedPunishmentId,
    statement: "  It was a mistake. ",
    now: 1_000,
  });
  expect(first).toEqual({ requested: true, punishmentReviewId: expect.any(String) });
  if (!first.requested) throw new Error(first.reason);
  await database.transaction().execute(async (transaction) => {
    const decision = await transaction
      .insertInto("punishment_review_decision")
      .values({ punishment_review_id: first.punishmentReviewId, created_at: new Date(1_500) })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("punishment_review_decision_upheld")
      .values({ punishment_review_decision_id: decision.id })
      .execute();
  });
  const second = await requestPunishmentReview(database, {
    keyring,
    accountId: ana,
    issuedPunishmentId,
    statement: "Please look again.",
    now: 2_000,
  });
  if (!second.requested) throw new Error(second.reason);
  expect(
    await requestPunishmentReview(database, { keyring, accountId: ana, issuedPunishmentId, statement: "Third." }),
  ).toEqual({
    requested: false,
    reason: "limit",
  });
  expect((await listPunishmentReviews(database, { keyring, actorAccountId: owner })).items).toEqual([
    {
      id: second.punishmentReviewId,
      issuedPunishmentId,
      applicationIdentifier: "shop",
      punishmentIdentifier: "ban",
      ruleIdentifier: "spam",
      identifier: "ana",
      statement: "Please look again.",
      createdAt: new Date(2_000),
      decision: null,
    },
    {
      id: first.punishmentReviewId,
      issuedPunishmentId,
      applicationIdentifier: "shop",
      punishmentIdentifier: "ban",
      ruleIdentifier: "spam",
      identifier: "ana",
      statement: "It was a mistake.",
      createdAt: new Date(1_000),
      decision: { outcome: "upheld", decidedAt: new Date(1_500) },
    },
  ]);
  expect(
    await readPagesOfOne((page) => listPunishmentReviews(database, { keyring, actorAccountId: owner, ...page })),
  ).toEqual((await listPunishmentReviews(database, { keyring, actorAccountId: owner })).items);
  expect((await listPunishmentReviews(database, { keyring, actorAccountId: ana })).items).toEqual([]);
});

test("only for the account's own active Punishment, with a statement of 1 to 2000 characters", async () => {
  const { database } = context.server;
  const bea = (await createTestAccount(database, "bea")).accountId;
  expect(
    await requestPunishmentReview(database, { keyring, accountId: bea, issuedPunishmentId, statement: "Mine?" }),
  ).toEqual({
    requested: false,
    reason: "none",
  });
  expect(
    await requestPunishmentReview(database, { keyring, accountId: ana, issuedPunishmentId, statement: "   " }),
  ).toEqual({
    requested: false,
    reason: "statement",
  });
  expect(
    await requestPunishmentReview(database, {
      keyring,
      accountId: ana,
      issuedPunishmentId,
      statement: "a".repeat(2001),
    }),
  ).toEqual({
    requested: false,
    reason: "statement",
  });
  expect(
    (
      await requestPunishmentReview(database, {
        keyring,
        accountId: ana,
        issuedPunishmentId,
        statement: "a".repeat(2000),
      })
    ).requested,
  ).toBe(true);
});

test("a review of a Punishment issued to Contacts only lists no Identifier", async () => {
  const { database } = context.server;
  const review = await requestPunishmentReview(database, {
    keyring,
    accountId: ana,
    issuedPunishmentId,
    statement: "Only my Email was punished.",
  });
  if (!review.requested) throw new Error(review.reason);
  await database
    .deleteFrom("issued_punishment_identifier")
    .where("issued_punishment_id", "=", issuedPunishmentId)
    .execute();
  expect((await listPunishmentReviews(database, { keyring, actorAccountId: owner })).items).toEqual([
    expect.objectContaining({ identifier: null, statement: "Only my Email was punished." }),
  ]);
});
