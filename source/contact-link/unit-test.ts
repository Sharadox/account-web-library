import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("links a free Contact to an account as a Contact Authentication Method, Required if asked", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const { contactId } = await findOrCreateEmailContact(memory.database, keyring, "second@example.com");
  const linked = await linkContact(memory.database, { accountId: ana.accountId, contactId, required: true });
  expect(linked).toEqual({ linked: true, authenticationMethodId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  const method = await memory.database
    .selectFrom("authentication_method")
    .innerJoin(
      "required_authentication_method",
      "required_authentication_method.authentication_method_id",
      "authentication_method.id",
    )
    .select("authentication_method.account_id")
    .where("authentication_method.id", "=", linked.linked ? linked.authenticationMethodId : "")
    .executeTakeFirstOrThrow();
  expect(method).toEqual({ account_id: ana.accountId });
  expect(await linkContact(memory.database, { accountId: ana.accountId, contactId })).toEqual({
    linked: false,
    reason: "already",
  });
});

test("refuses a Contact that belongs to another account", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  expect(await linkContact(memory.database, { accountId: bea.accountId, contactId: ana.contactId })).toEqual({
    linked: false,
    reason: "taken",
  });
});
