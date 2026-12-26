import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountRoles } from "@sharadox/account-web-library/account-role";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("an account's Roles: by hand, and by issued Punishments in force in that Application, each once", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const ana = await createTestAccount(memory.database, "ana");
  const shop = await createTestApplication(memory.database, owner.accountId, "shop");
  const blog = await createTestApplication(memory.database, owner.accountId, "blog");
  const index = await memory.database
    .insertInto("role")
    .values({ application_id: shop, identifier: "index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database.insertInto("account_role").values({ account_id: ana.accountId, role_id: index.id }).execute();
  const spam = await createTestRule(memory.database, { applicationId: shop, identifier: "spam" });
  const flood = await createTestRule(memory.database, { applicationId: shop, identifier: "flood" });
  const troll = await createTestRule(memory.database, { applicationId: blog, identifier: "troll", punishment: "mute" });
  await issueTestPunishment(memory.database, { rule: spam, contactIds: [ana.contactId], endsAt: new Date(10_000) });
  await issueTestPunishment(memory.database, { rule: flood, identifierIds: [ana.identifierId] });
  await issueTestPunishment(memory.database, { rule: troll, identifierIds: [ana.identifierId] });
  expect(await accountRoles(memory.database, { accountId: ana.accountId, applicationId: shop, now: 5_000 })).toEqual([
    { id: spam.roleId, identifier: "ban" },
    { id: index.id, identifier: "index" },
  ]);
  expect(await accountRoles(memory.database, { accountId: owner.accountId, applicationId: shop })).toEqual([]);
  expect(await accountRoles(memory.database, { accountId: ana.accountId, applicationId: blog })).toEqual([
    { id: troll.roleId, identifier: "mute" },
  ]);
  // Ended and lifted Punishments give nothing.
  await memory.database.deleteFrom("issued_punishment").where("rule_id", "=", flood.id).execute();
  expect(await accountRoles(memory.database, { accountId: ana.accountId, applicationId: shop, now: 20_000 })).toEqual([
    { id: index.id, identifier: "index" },
  ]);
});
