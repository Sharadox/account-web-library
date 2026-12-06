import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { activePunishments, listIssuedPunishments } from "@sharadox/account-web-library/punishment-list";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

/** A rule of the `shop` application (a Ban when `banSeconds` is given or null) and a punishment for it. */
const punishment = async (ownerId: string, identifier: string, endsAt: Date | null, ban?: number | null) => {
  let application = await memory.database
    .selectFrom("application")
    .select("id")
    .where("identifier", "=", "shop")
    .executeTakeFirst();
  application ??= await memory.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: ownerId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await createTestRule(memory.database, {
    applicationId: application.id,
    identifier,
    type: ban === undefined ? "warning" : "ban",
    seconds: ban ?? null,
  });
  return memory.database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id, created_at: new Date(0), ends_at: endsAt })
    .returning("id")
    .executeTakeFirstOrThrow();
};

test("an account's active Punishments, through its Identifier and its Contacts, each once, newest first", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const warning = await punishment(owner.accountId, "rudeness", new Date(10_000));
  const ban = await punishment(owner.accountId, "spam", null, null);
  const ended = await punishment(owner.accountId, "old", new Date(1_000));
  const other = await punishment(owner.accountId, "other", null);
  await memory.database
    .insertInto("punishment_identifier")
    .values([
      { punishment_id: warning.id, identifier_id: ana.identifierId },
      { punishment_id: ban.id, identifier_id: ana.identifierId },
      { punishment_id: ended.id, identifier_id: ana.identifierId },
      { punishment_id: other.id, identifier_id: owner.identifierId },
    ])
    .execute();
  await memory.database
    .insertInto("punishment_contact")
    .values({ punishment_id: ban.id, contact_id: ana.contactId })
    .execute();
  const punishments = await activePunishments(memory.database, { accountId: ana.accountId, now: 5_000 });
  expect(punishments).toEqual([
    {
      punishmentId: ban.id,
      applicationIdentifier: "shop",
      ruleIdentifier: "spam",
      type: "ban",
      createdAt: new Date(0),
      endsAt: null,
      reviewCount: 0,
    },
    {
      punishmentId: warning.id,
      applicationIdentifier: "shop",
      ruleIdentifier: "rudeness",
      type: "warning",
      createdAt: new Date(0),
      endsAt: new Date(10_000),
      reviewCount: 0,
    },
  ]);
  expect(await activePunishments(memory.database, { accountId: ana.accountId, now: 20_000 })).toHaveLength(1);
  expect(
    (await activePunishments(memory.database, { accountId: ana.accountId })).map(
      ({ ruleIdentifier }) => ruleIdentifier,
    ),
  ).toEqual(["spam"]);
});

test("an Application's owner lists every Punishment it issued, ended ones too, with whom it punished; nobody else", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const ended = await punishment(owner.accountId, "spam", new Date(1_000), 60);
  await memory.database
    .insertInto("punishment_identifier")
    .values({ punishment_id: ended.id, identifier_id: ana.identifierId })
    .execute();
  const lasting = await punishment(owner.accountId, "fraud", null, null);
  await memory.database
    .insertInto("punishment_contact")
    .values({ punishment_id: lasting.id, contact_id: ana.contactId })
    .execute();
  await memory.database
    .insertInto("punishment_review")
    .values({ punishment_id: lasting.id, statement: "Sorry." })
    .execute();
  const { id: applicationId } = await memory.database
    .selectFrom("application")
    .select("id")
    .where("identifier", "=", "shop")
    .executeTakeFirstOrThrow();
  expect(await listIssuedPunishments(memory.database, { actorAccountId: owner.accountId, applicationId })).toEqual([
    {
      punishmentId: lasting.id,
      ruleIdentifier: "fraud",
      type: "ban",
      createdAt: new Date(0),
      endsAt: null,
      identifier: null,
      addresses: ["ana@example.com"],
      reviewCount: 1,
    },
    {
      punishmentId: ended.id,
      ruleIdentifier: "spam",
      type: "ban",
      createdAt: new Date(0),
      endsAt: new Date(1_000),
      identifier: "ana",
      addresses: [],
      reviewCount: 0,
    },
  ]);
  expect(
    await listIssuedPunishments(memory.database, { actorAccountId: ana.accountId, applicationId }),
  ).toBeUndefined();
  expect(
    await listIssuedPunishments(memory.database, { actorAccountId: owner.accountId, applicationId: "junk" }),
  ).toBeUndefined();
  await memory.database.deleteFrom("punishment").execute();
  expect(await listIssuedPunishments(memory.database, { actorAccountId: owner.accountId, applicationId })).toEqual([]);
});
