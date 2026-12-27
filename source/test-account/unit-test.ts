import { decryptEmailAddress } from "@sharadox/account-web-library/email-address-field";
import { TEST_FIELD_KEYRING } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("an account named after its identifier, with <identifier>@example.com as its contact method", async () => {
  const ana = await createTestAccount(memory.database, "Ana");
  const row = await memory.database
    .selectFrom("email")
    .innerJoin("account_contact", "account_contact.contact_id", "email.contact_id")
    .select(["email.address_ciphertext", "account_contact.account_id", "email.contact_id"])
    .executeTakeFirstOrThrow();
  expect(row).toEqual({ address_ciphertext: expect.any(String), account_id: ana.accountId, contact_id: ana.contactId });
  expect(await decryptEmailAddress(TEST_FIELD_KEYRING, row.address_ciphertext)).toBe("ana@example.com");
  expect(ana.identifierId).toMatch(/^[0-9a-f-]{36}$/);
  expect(ana.authenticationMethodId).toMatch(/^[0-9a-f-]{36}$/);
  await expect(createTestAccount(memory.database, "ana")).rejects.toThrow(
    'test account "ana" not created: contact-taken',
  );
});
