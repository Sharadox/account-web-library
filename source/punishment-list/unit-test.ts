import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { encryptPunishmentReviewStatement } from "@sharadox/account-web-library/punishment-review-statement-field";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { activeIssuedPunishments, listIssuedPunishments } from "@sharadox/account-web-library/punishment-list";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("an account's active issued Punishments, through its Identifier and its Contacts, each once, newest first", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const shop = await createTestApplication(memory.database, owner.accountId, "shop");
  const blog = await createTestApplication(memory.database, owner.accountId, "blog");
  const rudeness = await createTestRule(memory.database, {
    applicationId: shop,
    identifier: "rudeness",
    punishment: "warning",
  });
  const spam = await createTestRule(memory.database, { applicationId: shop, identifier: "spam" });
  const troll = await createTestRule(memory.database, { applicationId: blog, identifier: "troll" });
  const warning = await issueTestPunishment(memory.database, {
    rule: rudeness,
    identifierIds: [ana.identifierId],
    createdAt: new Date(0),
    endsAt: new Date(10_000),
  });
  const ban = await issueTestPunishment(memory.database, {
    rule: spam,
    identifierIds: [ana.identifierId],
    contactIds: [ana.contactId],
    createdAt: new Date(1),
  });
  await issueTestPunishment(memory.database, {
    rule: spam,
    identifierIds: [ana.identifierId],
    endsAt: new Date(1_000),
  });
  await issueTestPunishment(memory.database, { rule: spam, identifierIds: [owner.identifierId] });
  const elsewhere = await issueTestPunishment(memory.database, {
    rule: troll,
    contactIds: [ana.contactId],
    createdAt: new Date(2),
  });
  await memory.database
    .insertInto("punishment_review")
    .values({
      issued_punishment_id: ban,
      statement_ciphertext: await encryptPunishmentReviewStatement(keyring, "Sorry."),
    })
    .execute();
  expect(
    await activeIssuedPunishments(memory.database, { accountId: ana.accountId, applicationId: shop, now: 5_000 }),
  ).toEqual([
    {
      issuedPunishmentId: ban,
      applicationIdentifier: "shop",
      punishmentIdentifier: "ban",
      ruleIdentifier: "spam",
      roleIdentifiers: ["ban"],
      createdAt: new Date(1),
      endsAt: null,
      reviewCount: 1,
    },
    {
      issuedPunishmentId: warning,
      applicationIdentifier: "shop",
      punishmentIdentifier: "warning",
      ruleIdentifier: "rudeness",
      roleIdentifiers: ["warning"],
      createdAt: new Date(0),
      endsAt: new Date(10_000),
      reviewCount: 0,
    },
  ]);
  expect(
    (await activeIssuedPunishments(memory.database, { accountId: ana.accountId, now: 20_000 })).map(
      ({ issuedPunishmentId }) => issuedPunishmentId,
    ),
  ).toEqual([elsewhere, ban]);
  expect(
    await activeIssuedPunishments(memory.database, { accountId: ana.accountId, applicationId: blog }),
  ).toHaveLength(1);
});

test("an Application's owner lists every Punishment it issued, ended ones too, with whom it punished; nobody else", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, owner.accountId, "shop");
  const spam = await createTestRule(memory.database, { applicationId, identifier: "spam", seconds: 60 });
  const fraud = await createTestRule(memory.database, { applicationId, identifier: "fraud" });
  const ended = await issueTestPunishment(memory.database, {
    rule: spam,
    identifierIds: [ana.identifierId],
    createdAt: new Date(0),
    endsAt: new Date(1_000),
  });
  const lasting = await issueTestPunishment(memory.database, {
    rule: fraud,
    contactIds: [ana.contactId],
    createdAt: new Date(5),
  });
  await memory.database
    .insertInto("punishment_review")
    .values({
      issued_punishment_id: lasting,
      statement_ciphertext: await encryptPunishmentReviewStatement(keyring, "Sorry."),
    })
    .execute();
  expect(
    (await listIssuedPunishments(memory.database, { keyring, actorAccountId: owner.accountId, applicationId }))!.items,
  ).toEqual([
    {
      issuedPunishmentId: lasting,
      punishmentIdentifier: "ban",
      ruleIdentifier: "fraud",
      createdAt: new Date(5),
      endsAt: null,
      identifier: null,
      addresses: ["ana@example.com"],
      reviewCount: 1,
    },
    {
      issuedPunishmentId: ended,
      punishmentIdentifier: "ban",
      ruleIdentifier: "spam",
      createdAt: new Date(0),
      endsAt: new Date(1_000),
      identifier: "ana",
      addresses: [],
      reviewCount: 0,
    },
  ]);
  const ofOne = await listIssuedPunishments(memory.database, {
    keyring,
    actorAccountId: owner.accountId,
    applicationId,
    limit: 1,
  });
  expect(ofOne!.items.map(({ issuedPunishmentId, addresses }) => [issuedPunishmentId, addresses])).toEqual([
    [lasting, ["ana@example.com"]],
  ]);
  expect(
    await listIssuedPunishments(memory.database, {
      keyring,
      actorAccountId: owner.accountId,
      applicationId,
      cursor: ofOne!.nextCursor,
    }),
  ).toEqual({ items: [expect.objectContaining({ issuedPunishmentId: ended })], nextCursor: null });
  expect(
    await listIssuedPunishments(memory.database, { keyring, actorAccountId: ana.accountId, applicationId }),
  ).toBeUndefined();
  expect(
    await listIssuedPunishments(memory.database, { keyring, actorAccountId: owner.accountId, applicationId: "junk" }),
  ).toBeUndefined();
  await memory.database.deleteFrom("issued_punishment").execute();
  expect(
    await listIssuedPunishments(memory.database, { keyring, actorAccountId: owner.accountId, applicationId }),
  ).toEqual({
    items: [],
    nextCursor: null,
  });
});

test("an issued Punishment's Emails are listed opened, in alphabetical order", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const applicationId = await createTestApplication(memory.database, owner.accountId, "shop");
  const fraud = await createTestRule(memory.database, { applicationId, identifier: "fraud" });
  const other = await findOrCreateEmailContact(memory.database, keyring, "aaa@example.com");
  await issueTestPunishment(memory.database, { rule: fraud, contactIds: [ana.contactId, other.contactId] });
  expect(
    (await listIssuedPunishments(memory.database, {
      keyring,
      actorAccountId: owner.accountId,
      applicationId,
    }))!.items.map(({ addresses }) => addresses),
  ).toEqual([["aaa@example.com", "ana@example.com"]]);
});
