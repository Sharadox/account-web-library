import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { findOrCreatePreparedAccount } from "@sharadox/account-web-library/prepared-account";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("the account of an Email, made once with the Index Role of the Application named; one that can't be made throws, named", async () => {
  const { database } = memory;
  const owner = await createTestAccount(database, "owner");
  const applicationId = await createTestApplication(database, owner.accountId, "site");
  const { id: roleId } = await database
    .insertInto("role")
    .values({ application_id: applicationId, identifier: "index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await database.insertInto("role_index").values({ role_id: roleId, application_id: applicationId }).execute();
  const account = { name: "Bea", identifier: "bea", email: "Bea@Example.com" };
  const made = await findOrCreatePreparedAccount(database, {
    keyring,
    account,
    what: "Bea",
    applicationIdentifier: "site",
  });
  expect(await findOrCreatePreparedAccount(database, { keyring, account, what: "Bea" })).toBe(made);
  expect(
    await database
      .selectFrom("account_role")
      .innerJoin("role", "role.id", "account_role.role_id")
      .select("role.identifier")
      .where("account_role.account_id", "=", made)
      .execute(),
  ).toEqual([{ identifier: "index" }]);
  await expect(
    findOrCreatePreparedAccount(database, {
      keyring,
      account: { name: "Other", identifier: "bea", email: "other@example.com" },
      what: 'the preview account "bea"',
    }),
  ).rejects.toThrow('the preview account "bea" can\'t be made: identifier-taken');
});
