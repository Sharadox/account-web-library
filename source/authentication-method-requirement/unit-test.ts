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
  const rows = await memory.database
    .selectFrom("required_authentication_method")
    .select("authentication_method_id")
    .execute();
  expect(rows).toEqual([{ authentication_method_id: ana.authenticationMethodId }]);
});

test("a Required method made not Required again loses its row", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const change = { accountId: ana.accountId, authenticationMethodId: ana.authenticationMethodId };
  await setAuthenticationMethodRequired(memory.database, { ...change, required: true });
  await setAuthenticationMethodRequired(memory.database, { ...change, required: true });
  expect(await setAuthenticationMethodRequired(memory.database, { ...change, required: false })).toEqual({
    changed: true,
  });
  expect(await memory.database.selectFrom("required_authentication_method").selectAll().execute()).toEqual([]);
});
