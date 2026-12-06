import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccount } from "@sharadox/account-web-library/account-creation";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("stores the account with its Name, Identifier and Email as a Contact Authentication Method", async () => {
  const { contactId } = await findOrCreateEmailContact(memory.database, "ana@example.com");
  const result = await createAccount(memory.database, {
    name: "  Ana   Pires ",
    identifier: "Ana",
    contactId,
    now: 1_000,
  });
  if (!result.created) throw new Error(result.reason);
  const account = await memory.database.selectFrom("account").selectAll().executeTakeFirstOrThrow();
  expect(account).toEqual({ id: result.accountId, name: "Ana Pires", created_at: new Date(1_000) });
  expect(result.identifierId).toMatch(/^[0-9a-f-]{36}$/);
  expect(result.authenticationMethodId).toMatch(/^[0-9a-f-]{36}$/);
});

test("joins the Index Authorization Group of the application named, when it exists", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const application = await memory.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const group = await memory.database
    .insertInto("authorization_group")
    .values({ application_id: application.id, identifier: "index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const { contactId } = await findOrCreateEmailContact(memory.database, "bea@example.com");
  const result = await createAccount(memory.database, {
    name: "Bea",
    identifier: "bea",
    contactId,
    applicationIdentifier: "shop",
  });
  const memberships = await memory.database.selectFrom("account_authorization_group").selectAll().execute();
  expect(memberships).toEqual([
    { id: expect.any(String), account_id: result.created ? result.accountId : "", authorization_group_id: group.id },
  ]);
  const other = await findOrCreateEmailContact(memory.database, "cid@example.com");
  expect(
    (
      await createAccount(memory.database, {
        name: "Cid",
        identifier: "cid",
        contactId: other.contactId,
        applicationIdentifier: "none",
      })
    ).created,
  ).toBe(true);
});

test("refuses a bad Name, an unavailable Identifier or a Contact that has an account, storing nothing", async () => {
  await createTestAccount(memory.database, "ana");
  const { contactId } = await findOrCreateEmailContact(memory.database, "bea@example.com");
  expect(await createAccount(memory.database, { name: "", identifier: "bea", contactId })).toEqual({
    created: false,
    reason: "name",
  });
  expect(await createAccount(memory.database, { name: "Bea", identifier: "-", contactId })).toEqual({
    created: false,
    reason: "identifier-invalid",
  });
  expect(await createAccount(memory.database, { name: "Bea", identifier: "ANA", contactId })).toEqual({
    created: false,
    reason: "identifier-taken",
  });
  const ana = await memory.database
    .selectFrom("email")
    .select("contact_id")
    .where("address", "=", "ana@example.com")
    .executeTakeFirstOrThrow();
  expect(await createAccount(memory.database, { name: "Bea", identifier: "bea", contactId: ana.contact_id })).toEqual({
    created: false,
    reason: "contact-taken",
  });
  expect(await memory.database.selectFrom("account").select("name").execute()).toEqual([{ name: "ana" }]);
});

test("an identifier held by a Punishment of someone else is refused", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const identifier = await memory.database
    .insertInto("identifier")
    .values({ value: "held" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const application = await memory.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await createTestRule(memory.database, {
    applicationId: application.id,
    identifier: "spam",
    type: "warning",
  });
  const punishment = await memory.database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: rule.punishment_type_id, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("punishment_identifier")
    .values({ punishment_id: punishment.id, identifier_id: identifier.id })
    .execute();
  const { contactId } = await findOrCreateEmailContact(memory.database, "bea@example.com");
  expect(await createAccount(memory.database, { name: "Bea", identifier: "held", contactId })).toEqual({
    created: false,
    reason: "identifier-punishment",
  });
  await memory.database
    .insertInto("punishment_contact")
    .values({ punishment_id: punishment.id, contact_id: contactId })
    .execute();
  expect((await createAccount(memory.database, { name: "Bea", identifier: "held", contactId })).created).toBe(true);
});

test("any other failure is thrown, storing nothing", async () => {
  await expect(
    createAccount(memory.database, {
      name: "Bea",
      identifier: "bea",
      contactId: "00000000-0000-7000-8000-000000000000",
    }),
  ).rejects.toThrow();
  expect(await memory.database.selectFrom("account").select("id").execute()).toEqual([]);
});
