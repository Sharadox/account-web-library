import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { readVerifiedEmails } from "@sharadox/account-web-library/verified-email-read";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("an account's Emails, each proven by a code, lowercase and in order; none for another account or none at all", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "ana");
  const { contactId } = await findOrCreateEmailContact(database, keyring, "Ana.Work@Example.com");
  await linkContact(database, { accountId: ana.accountId, contactId });
  // A Contact asked for but never proven belongs to nobody.
  await findOrCreateEmailContact(database, keyring, "stranger@example.com");
  await createTestAccount(database, "bea");
  expect(await readVerifiedEmails(database, keyring, ana.accountId)).toEqual([
    "ana.work@example.com",
    "ana@example.com",
  ]);
  expect(await readVerifiedEmails(database, keyring, "00000000-0000-7000-8000-000000000000")).toEqual([]);
  expect(await readVerifiedEmails(database, keyring, "not an id")).toEqual([]);
});
