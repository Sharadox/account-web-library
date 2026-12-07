import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { deleteAccess, deleteAllAccesses } from "@sharadox/account-web-library/access-delete";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("deleting an Access stops it at once and keeps nothing; only the account's own", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  const access = await createAccess(memory.database, {
    kind: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(memory.database, ana.accountId),
  });
  expect(await deleteAccess(memory.database, { accountId: bea.accountId, accessId: access.accessId })).toEqual({
    deleted: false,
  });
  expect(await deleteAccess(memory.database, { accountId: ana.accountId, accessId: access.accessId })).toEqual({
    deleted: true,
  });
  expect(await readAccess(memory.database, { applicationIdentifier: "example", token: access.token })).toBeUndefined();
});

test("signing out of everything deletes every Access of the account", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  await createAccess(memory.database, {
    kind: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(memory.database, ana.accountId),
  });
  await createAccess(memory.database, {
    kind: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(memory.database, ana.accountId),
  });
  await createAccess(memory.database, {
    kind: "application",
    accountId: bea.accountId,
    applicationId: await createTestApplication(memory.database, bea.accountId),
  });
  expect(await deleteAllAccesses(memory.database, { accountId: ana.accountId })).toBe(2);
  expect(await memory.database.selectFrom("access").select("account_id").execute()).toEqual([
    { account_id: bea.accountId },
  ]);
});
