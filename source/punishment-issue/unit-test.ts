import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createApplication } from "@sharadox/account-web-library/application";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createPunishment } from "@sharadox/account-web-library/punishment";
import { issuePunishment } from "@sharadox/account-web-library/punishment-issue";
import { defineRule } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: string;
let applicationId: string;
const rule = async (identifier: string, banSeconds?: number | null) => {
  const defined = await defineRule(context.server.database, {
    actorAccountId: owner,
    applicationId,
    identifier,
    punishments: banSeconds === undefined ? [] : [{ identifier: "ban", seconds: banSeconds }],
  });
  if (!defined.defined) throw new Error(defined.reason);
  return defined.ruleId;
};
beforeEach(async () => {
  context = await createTestServer();
  owner = (await createTestAccount(context.server.database, "owner")).accountId;
  const created = await createApplication(context.server.database, { ownerAccountId: owner, identifier: "shop" });
  if (!created.created) throw new Error(created.reason);
  applicationId = created.applicationId;
  for (const identifier of ["ban", "warning"])
    await createPunishment(context.server.database, { actorAccountId: owner, applicationId, identifier });
});
afterEach(() => context.close());

test("a Punishment attaches to the account's Identifier and every Contact; a Ban lasts the Rule's time", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  // The server's own Application, where the bell is.
  await setUpAccountApplication(context.server, { ownerAccountId: owner });
  const second = await findOrCreateEmailContact(database, keyring, "second@example.com");
  await linkContact(database, { accountId: ana.accountId, contactId: second.contactId });
  const issued = await issuePunishment(context.server, {
    actorAccountId: owner,
    ruleId: await rule("spam", 60),
    accountId: ana.accountId,
    now: 1_000,
  });
  expect(issued).toEqual({
    issued: true,
    punishments: [{ issuedPunishmentId: expect.any(String), punishmentIdentifier: "ban", endsAt: new Date(61_000) }],
    deliver: expect.any(Function),
  });
  if (!issued.issued) throw new Error(issued.reason);
  // The account is told, in its bell and at each of its Emails, once the answer is sent.
  expect(context.communications).toEqual([]);
  await issued.deliver();
  expect(context.communications.map(({ address, content }) => ({ address, content }))).toEqual(
    ["ana@example.com", "second@example.com"].map((address) => ({
      address,
      content: { type: "punishment-issued", application: "shop", rule: "spam", endsOn: "1970-01-01" },
    })),
  );
  expect(await database.selectFrom("application_communication").select("account_id").execute()).toEqual([
    { account_id: ana.accountId },
  ]);
  const issuedPunishmentId = issued.punishments[0]!.issuedPunishmentId;
  expect(
    await database
      .selectFrom("issued_punishment_identifier")
      .select(["issued_punishment_id", "identifier_id"])
      .execute(),
  ).toEqual([{ issued_punishment_id: issuedPunishmentId, identifier_id: ana.identifierId }]);
  const contacts = await database.selectFrom("issued_punishment_contact").select("contact_id").execute();
  expect(contacts.map(({ contact_id }) => contact_id).sort()).toEqual([ana.contactId, second.contactId].sort());
  const row = await database
    .selectFrom("issued_punishment")
    .innerJoin("issued_punishment_end", "issued_punishment_end.issued_punishment_id", "issued_punishment.id")
    .select(["issued_punishment.created_at", "issued_punishment_end.ends_at"])
    .where("issued_punishment.id", "=", issuedPunishmentId)
    .executeTakeFirstOrThrow();
  expect(row).toEqual({ created_at: new Date(1_000), ends_at: new Date(61_000) });
});

test("a permanent Ban never ends; a Rule carries each of its Punishments; a Rule without one has none to give", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  expect(
    await issuePunishment(context.server, {
      actorAccountId: owner,
      ruleId: await rule("fraud", null),
      accountId: ana.accountId,
    }),
  ).toMatchObject({ issued: true, punishments: [{ punishmentIdentifier: "ban", endsAt: null }] });
  const late = await defineRule(database, {
    actorAccountId: owner,
    applicationId,
    identifier: "late",
    punishments: [
      { identifier: "warning", seconds: 5 },
      { identifier: "ban", seconds: null },
    ],
  });
  if (!late.defined) throw new Error(late.reason);
  const both = await issuePunishment(context.server, {
    actorAccountId: owner,
    ruleId: late.ruleId,
    accountId: ana.accountId,
    now: 0,
  });
  expect(both).toMatchObject({
    issued: true,
    punishments: [
      { punishmentIdentifier: "ban", endsAt: null },
      { punishmentIdentifier: "warning", endsAt: new Date(5_000) },
    ],
  });
  if (!both.issued) throw new Error(both.reason);
  await both.deliver();
  expect(context.communications.at(-1)!.content).toEqual({
    type: "punishment-issued",
    application: "shop",
    rule: "late",
    endsOn: null,
  });
  expect(
    await issuePunishment(context.server, {
      actorAccountId: owner,
      ruleId: await rule("rudeness"),
      accountId: ana.accountId,
    }),
  ).toEqual({ issued: false, reason: "punishment" });
});

test("only the Rule's Application owner issues Punishments, for a known Rule and account", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const spam = await rule("spam", 60);
  expect(
    await issuePunishment(context.server, { actorAccountId: ana.accountId, ruleId: spam, accountId: owner }),
  ).toEqual({
    issued: false,
    reason: "owner",
  });
  expect(
    await issuePunishment(context.server, { actorAccountId: owner, ruleId: "junk", accountId: ana.accountId }),
  ).toEqual({
    issued: false,
    reason: "none",
  });
  expect(
    await issuePunishment(context.server, {
      actorAccountId: owner,
      ruleId: spam,
      accountId: "0193a1b2-0000-7000-8000-000000000000",
    }),
  ).toEqual({ issued: false, reason: "none" });
  expect(
    await issuePunishment(context.server, {
      actorAccountId: owner,
      ruleId: "0193a1b2-0000-7000-8000-000000000000",
      accountId: ana.accountId,
    }),
  ).toEqual({ issued: false, reason: "none" });
  expect(await issuePunishment(context.server, { actorAccountId: owner, ruleId: spam, accountId: "junk" })).toEqual({
    issued: false,
    reason: "none",
  });
});
