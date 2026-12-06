import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { issuePenalty } from "@sharadox/account-web-library/penalty-issue";
import { defineRule } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let applicationId: string;
const rule = async (key: string, banSeconds?: number | null) => {
  const defined = await defineRule(context.server.database, { actorAccountId: owner, applicationId, key, banSeconds });
  if (!defined.defined) throw new Error(defined.reason);
  return defined.ruleId;
};
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "owner")).accountId;
  const created = await createApplication(context.server.database, { ownerAccountId: owner, key: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
});
afterEach(() => context.close());

test("a Penalty attaches to the account's Identifier and every Contact; a Ban lasts the Rule's time", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const second = await findOrCreateEmailContact(database, "second@example.com");
  await linkContact(database, { accountId: ana.accountId, contactId: second.contactId });
  const issued = await issuePenalty(database, {
    actorAccountId: owner,
    ruleId: await rule("spam", 60),
    accountId: ana.accountId,
    now: 1_000,
  });
  expect(issued).toEqual({ issued: true, penaltyId: expect.any(String), endsAt: new Date(61_000) });
  if (!issued.issued) throw new Error(issued.reason);
  expect(await database.selectFrom("penalty_identifier").select(["penalty_id", "identifier_id"]).execute()).toEqual([
    { penalty_id: issued.penaltyId, identifier_id: ana.identifierId },
  ]);
  const contacts = await database.selectFrom("penalty_contact").select("contact_id").orderBy("contact_id").execute();
  expect(contacts.map(({ contact_id }) => contact_id).sort()).toEqual([ana.contactId, second.contactId].sort());
  const row = await database
    .selectFrom("penalty")
    .select(["created_at", "ends_at"])
    .where("id", "=", issued.penaltyId)
    .executeTakeFirstOrThrow();
  expect(row).toEqual({ created_at: new Date(1_000), ends_at: new Date(61_000) });
});

test("a permanent Ban never ends; a Penalty that isn't a Ban ends when the issuer says, or never", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  expect(
    await issuePenalty(database, {
      actorAccountId: owner,
      ruleId: await rule("fraud", null),
      accountId: ana.accountId,
    }),
  ).toMatchObject({
    issued: true,
    endsAt: null,
  });
  const rudeness = await rule("rudeness");
  expect(
    await issuePenalty(database, {
      actorAccountId: owner,
      ruleId: rudeness,
      accountId: ana.accountId,
      now: 0,
      endsAt: new Date(5_000),
    }),
  ).toMatchObject({
    issued: true,
    endsAt: new Date(5_000),
  });
  expect(
    await issuePenalty(database, { actorAccountId: owner, ruleId: rudeness, accountId: ana.accountId }),
  ).toMatchObject({
    issued: true,
    endsAt: null,
  });
  expect(
    await issuePenalty(database, {
      actorAccountId: owner,
      ruleId: rudeness,
      accountId: ana.accountId,
      now: 5_000,
      endsAt: new Date(5_000),
    }),
  ).toEqual({
    issued: false,
    reason: "ends-invalid",
  });
});

test("only the Rule's Application owner issues Penalties, for a known Rule and account", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const spam = await rule("spam", 60);
  expect(await issuePenalty(database, { actorAccountId: ana.accountId, ruleId: spam, accountId: owner })).toEqual({
    issued: false,
    reason: "owner",
  });
  expect(await issuePenalty(database, { actorAccountId: owner, ruleId: "junk", accountId: ana.accountId })).toEqual({
    issued: false,
    reason: "none",
  });
  expect(
    await issuePenalty(database, {
      actorAccountId: owner,
      ruleId: spam,
      accountId: "0193a1b2-0000-7000-8000-000000000000",
    }),
  ).toEqual({ issued: false, reason: "none" });
  expect(
    await issuePenalty(database, {
      actorAccountId: owner,
      ruleId: "0193a1b2-0000-7000-8000-000000000000",
      accountId: ana.accountId,
    }),
  ).toEqual({ issued: false, reason: "none" });
  expect(await issuePenalty(database, { actorAccountId: owner, ruleId: spam, accountId: "junk" })).toEqual({
    issued: false,
    reason: "none",
  });
});
