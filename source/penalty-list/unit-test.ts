import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { activePenalties } from "@sharadox/account-web-library/penalty-list";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

/** A rule of the `shop` application (a Ban when `banSeconds` is given or null) and a penalty for it. */
const penalty = async (ownerId: string, key: string, endsAt: Date | null, ban?: number | null) => {
  let application = await memory.database
    .selectFrom("application")
    .select("id")
    .where("key", "=", "shop")
    .executeTakeFirst();
  application ??= await memory.database
    .insertInto("application")
    .values({ key: "shop", owner_account_id: ownerId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await memory.database
    .insertInto("rule")
    .values({ application_id: application.id, key })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (ban !== undefined)
    await memory.database.insertInto("rule_ban").values({ rule_id: rule.id, duration_seconds: ban }).execute();
  return memory.database
    .insertInto("penalty")
    .values({ rule_id: rule.id, created_at: new Date(0), ends_at: endsAt })
    .returning("id")
    .executeTakeFirstOrThrow();
};

test("an account's active Penalties, through its Identifier and its Contacts, each once, newest first", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const warning = await penalty(owner.accountId, "rudeness", new Date(10_000));
  const ban = await penalty(owner.accountId, "spam", null, null);
  const ended = await penalty(owner.accountId, "old", new Date(1_000));
  const other = await penalty(owner.accountId, "other", null);
  await memory.database
    .insertInto("penalty_identifier")
    .values([
      { penalty_id: warning.id, identifier_id: ana.identifierId },
      { penalty_id: ban.id, identifier_id: ana.identifierId },
      { penalty_id: ended.id, identifier_id: ana.identifierId },
      { penalty_id: other.id, identifier_id: owner.identifierId },
    ])
    .execute();
  await memory.database
    .insertInto("penalty_contact")
    .values({ penalty_id: ban.id, contact_id: ana.contactId })
    .execute();
  const penalties = await activePenalties(memory.database, { accountId: ana.accountId, now: 5_000 });
  expect(penalties).toEqual([
    {
      penaltyId: ban.id,
      applicationKey: "shop",
      ruleKey: "spam",
      ban: true,
      createdAt: new Date(0),
      endsAt: null,
      reviewCount: 0,
    },
    {
      penaltyId: warning.id,
      applicationKey: "shop",
      ruleKey: "rudeness",
      ban: false,
      createdAt: new Date(0),
      endsAt: new Date(10_000),
      reviewCount: 0,
    },
  ]);
  expect(await activePenalties(memory.database, { accountId: ana.accountId, now: 20_000 })).toHaveLength(1);
  expect((await activePenalties(memory.database, { accountId: ana.accountId })).map(({ ruleKey }) => ruleKey)).toEqual([
    "spam",
  ]);
});
