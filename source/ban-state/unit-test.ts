import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { banState } from "@sharadox/account-web-library/ban-state";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

const banned = async (ownerId: string, contactId: string, identifier: string, endsAt: Date | null, ban: boolean) => {
  let application = await memory.database.selectFrom("application").select("id").executeTakeFirst();
  application ??= await memory.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: ownerId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await createTestRule(memory.database, {
    applicationId: application.id,
    identifier,
    type: ban ? "ban" : "warning",
    seconds: 60,
  });
  const punishment = await memory.database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id, created_at: new Date(0), ends_at: endsAt })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("punishment_contact")
    .values({ punishment_id: punishment.id, contact_id: contactId })
    .execute();
  return punishment.id;
};

test("not banned without an active Ban; a non-ban Punishment doesn't ban", async () => {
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
    punishmentIds: [long, short],
  });
  const forever = await banned(owner.accountId, ana.contactId, "c", null, true);
  expect(await banState(memory.database, { accountId: ana.accountId, now: 15_000 })).toEqual({
    banned: true,
    endsAt: null,
    punishmentIds: [forever, long],
  });
});
