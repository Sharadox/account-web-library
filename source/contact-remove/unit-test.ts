import { readTestEmails } from "@sharadox/account-web-library/test-stored-value";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { removeContact } from "@sharadox/account-web-library/contact-remove";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("removes a Contact and its method; the Contact itself goes unless a Punishment holds it", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const second = await findOrCreateEmailContact(memory.database, keyring, "second@example.com");
  await linkContact(memory.database, { accountId: ana.accountId, contactId: second.contactId });
  expect(await removeContact(memory.database, { accountId: ana.accountId, contactId: second.contactId })).toEqual({
    removed: true,
  });
  expect(await readTestEmails(memory.database)).toEqual(["ana@example.com"]);
  const third = await findOrCreateEmailContact(memory.database, keyring, "third@example.com");
  await linkContact(memory.database, { accountId: ana.accountId, contactId: third.contactId });
  const application = await memory.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: ana.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await createTestRule(memory.database, {
    applicationId: application.id,
    identifier: "spam",
    punishment: "warning",
  });
  await issueTestPunishment(memory.database, { rule, contactIds: [third.contactId] });
  expect(await removeContact(memory.database, { accountId: ana.accountId, contactId: third.contactId })).toEqual({
    removed: true,
  });
  expect(await readTestEmails(memory.database)).toEqual(["ana@example.com", "third@example.com"]);
  expect(await memory.database.selectFrom("authentication_method").select("id").execute()).toHaveLength(1);
});

test("refuses to remove the last Contact, or a Contact that isn't the account's", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const bea = await createTestAccount(memory.database, "bea");
  expect(await removeContact(memory.database, { accountId: ana.accountId, contactId: ana.contactId })).toEqual({
    removed: false,
    reason: "last",
  });
  expect(await removeContact(memory.database, { accountId: ana.accountId, contactId: bea.contactId })).toEqual({
    removed: false,
    reason: "none",
  });
});
