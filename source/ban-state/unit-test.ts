import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { BAN_PUNISHMENT, BAN_ROLE, banState } from "@sharadox/account-web-library/ban-state";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

let shop: string;
const banned = async (ownerId: string, contactId: string, identifier: string, endsAt: Date | null, ban: boolean) => {
  shop = await createTestApplication(memory.database, ownerId, "shop");
  const rule = await createTestRule(memory.database, {
    applicationId: shop,
    identifier,
    punishment: ban ? BAN_PUNISHMENT : "warning",
  });
  return issueTestPunishment(memory.database, { rule, contactIds: [contactId], createdAt: new Date(0), endsAt });
};

test("not banned without an issued Punishment in force giving the Ban Role there", async () => {
  expect([BAN_ROLE, BAN_PUNISHMENT]).toEqual(["ban", "ban"]);
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  await banned(owner.accountId, ana.contactId, "rudeness", null, false);
  expect(await banState(memory.database, { accountId: ana.accountId, applicationId: shop })).toEqual({ banned: false });
  await banned(owner.accountId, ana.contactId, "spam", null, true);
  const blog = await createTestApplication(memory.database, owner.accountId, "blog");
  expect(await banState(memory.database, { accountId: ana.accountId, applicationId: blog })).toEqual({ banned: false });
});

test("banned until the latest end; a permanent Ban wins", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const short = await banned(owner.accountId, ana.contactId, "a", new Date(10_000), true);
  const long = await banned(owner.accountId, ana.contactId, "b", new Date(20_000), true);
  expect(await banState(memory.database, { accountId: ana.accountId, applicationId: shop, now: 5_000 })).toEqual({
    banned: true,
    endsAt: new Date(20_000),
    issuedPunishmentIds: [long, short],
  });
  const forever = await banned(owner.accountId, ana.contactId, "c", null, true);
  expect(await banState(memory.database, { accountId: ana.accountId, applicationId: shop, now: 15_000 })).toEqual({
    banned: true,
    endsAt: null,
    issuedPunishmentIds: [forever, long],
  });
});
