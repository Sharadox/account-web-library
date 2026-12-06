import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { banState } from "@sharadox/account-web-library/ban-state";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

const banned = async (ownerId: string, contactId: string, key: string, endsAt: Date | null, ban: boolean) => {
  let application = await memory.database.selectFrom("application").select("id").executeTakeFirst();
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
  if (ban) await memory.database.insertInto("rule_ban").values({ rule_id: rule.id, duration_seconds: 60 }).execute();
  const penalty = await memory.database
    .insertInto("penalty")
    .values({ rule_id: rule.id, created_at: new Date(0), ends_at: endsAt })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("penalty_contact")
    .values({ penalty_id: penalty.id, contact_id: contactId })
    .execute();
  return penalty.id;
};

test("not banned without an active Ban; a non-ban Penalty doesn't ban", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  expect(await banState(memory.database, { accountId: ana.accountId })).toEqual({ banned: false });
  await banned(owner.accountId, ana.contactId, "rudeness", null, false);
  expect(await banState(memory.database, { accountId: ana.accountId, now: 0 })).toEqual({ banned: false });
});

test("banned until the latest end; a permanent Ban wins", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const short = await banned(owner.accountId, ana.contactId, "a", new Date(10_000), true);
  const long = await banned(owner.accountId, ana.contactId, "b", new Date(20_000), true);
  expect(await banState(memory.database, { accountId: ana.accountId, now: 5_000 })).toEqual({
    banned: true,
    endsAt: new Date(20_000),
    penaltyIds: [long, short],
  });
  const forever = await banned(owner.accountId, ana.contactId, "c", null, true);
  expect(await banState(memory.database, { accountId: ana.accountId, now: 15_000 })).toEqual({
    banned: true,
    endsAt: null,
    penaltyIds: [forever, long],
  });
});
