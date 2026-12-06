import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { setAuthenticationMethodRequired } from "@sharadox/account-web-library/authentication-method-requirement";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("makes one of the account's methods Required or not; another account's is left alone", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  expect(
    await setAuthenticationMethodRequired(memory.database, {
      accountId: ana.accountId,
      authenticationMethodId: ana.authenticationMethodId,
      required: true,
    }),
  ).toEqual({ changed: true });
  expect(
    await setAuthenticationMethodRequired(memory.database, {
      accountId: ana.accountId,
      authenticationMethodId: bea.authenticationMethodId,
      required: true,
    }),
  ).toEqual({ changed: false });
  const rows = await memory.database.selectFrom("authentication_method").select(["id", "required"]).execute();
  expect(rows.find(({ id }) => id === ana.authenticationMethodId)?.required).toBe(true);
  expect(rows.find(({ id }) => id === bea.authenticationMethodId)?.required).toBe(false);
});
