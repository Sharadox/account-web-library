import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { removeContact } from "@sharadox/account-web-library/contact-removal";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("removes a Contact and its method; the Contact itself goes unless a Penalty holds it", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const second = await findOrCreateEmailContact(memory.database, "second@example.com");
  await linkContact(memory.database, { accountId: ana.accountId, contactId: second.contactId });
  expect(await removeContact(memory.database, { accountId: ana.accountId, contactId: second.contactId })).toEqual({
    removed: true,
  });
  expect(await memory.database.selectFrom("email").select("address").execute()).toEqual([
    { address: "ana@example.com" },
  ]);
  const third = await findOrCreateEmailContact(memory.database, "third@example.com");
  await linkContact(memory.database, { accountId: ana.accountId, contactId: third.contactId });
  const application = await memory.database
    .insertInto("application")
    .values({ key: "shop", owner_account_id: ana.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await memory.database
    .insertInto("rule")
    .values({ application_id: application.id, key: "spam" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const penalty = await memory.database
    .insertInto("penalty")
    .values({ rule_id: rule.id, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("penalty_contact")
    .values({ penalty_id: penalty.id, contact_id: third.contactId })
    .execute();
  expect(await removeContact(memory.database, { accountId: ana.accountId, contactId: third.contactId })).toEqual({
    removed: true,
  });
  expect(await memory.database.selectFrom("email").select("address").orderBy("address").execute()).toEqual([
    { address: "ana@example.com" },
    { address: "third@example.com" },
  ]);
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
