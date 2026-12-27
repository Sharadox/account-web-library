import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { findEmailContact, findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("one Contact per Email: found when it exists, made (without an account) when not", async () => {
  expect(await findEmailContact(memory.database, keyring, "Ana@Example.com")).toBeUndefined();
  const made = await findOrCreateEmailContact(memory.database, keyring, " Ana@Example.com ");
  expect(made).toEqual({ contactId: expect.stringMatching(/^[0-9a-f-]{36}$/), address: "ana@example.com" });
  expect(await findOrCreateEmailContact(memory.database, keyring, "ana@example.com")).toEqual(made);
  expect(await findEmailContact(memory.database, keyring, "ANA@example.com")).toEqual({ ...made, accountId: null });
  expect(await memory.database.selectFrom("contact").select("id").execute()).toHaveLength(1);
});

test("throws for text that isn't an email address; finding one gives undefined", async () => {
  await expect(findOrCreateEmailContact(memory.database, keyring, "nope")).rejects.toThrow("not an email address");
  expect(await findEmailContact(memory.database, keyring, "nope")).toBeUndefined();
});

test("two at once for the same address end with one Contact with an Email", async () => {
  const [a, b] = await Promise.all([
    findOrCreateEmailContact(memory.database, keyring, "race@example.com"),
    findOrCreateEmailContact(memory.database, keyring, "race@example.com"),
  ]);
  expect(a).toEqual(b);
  expect(await memory.database.selectFrom("email").select("contact_id").execute()).toHaveLength(1);
  // A Contact has exactly one type (Email): none is left without one.
  expect(await memory.database.selectFrom("contact").select("id").execute()).toHaveLength(1);
});

test("a Contact has exactly one type, an Email, checked at commit", async () => {
  await expect(memory.database.insertInto("contact").defaultValues().execute()).rejects.toThrow(
    "contact has 0 type rows (exactly-one)",
  );
  const { contactId } = await findOrCreateEmailContact(memory.database, keyring, "ana@example.com");
  await expect(memory.database.deleteFrom("email").where("contact_id", "=", contactId).execute()).rejects.toThrow(
    "contact has 0 type rows (exactly-one)",
  );
  // Going with its Contact, the Email takes nothing with it that must stay.
  await memory.database.deleteFrom("contact").where("id", "=", contactId).execute();
  expect(await memory.database.selectFrom("email").select("id").execute()).toEqual([]);
});
