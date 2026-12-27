import { decryptAccountName } from "@sharadox/account-web-library/account-name-field";
import { emailAddressIndex } from "@sharadox/account-web-library/email-address-field";
import { encryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createAccount } from "@sharadox/account-web-library/account-create";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("stores the account with its Name, Identifier and Email as a Contact Authentication Method", async () => {
  const { contactId } = await findOrCreateEmailContact(memory.database, keyring, "ana@example.com");
  const result = await createAccount(memory.database, {
    keyring,
    name: "  Ana   Pires ",
    identifier: "Ana",
    contactId,
    now: 1_000,
  });
  if (!result.created) throw new Error(result.reason);
  const account = await memory.database
    .selectFrom("account")
    .select(["id", "name_ciphertext", "created_at"])
    .executeTakeFirstOrThrow();
  expect(account).toEqual({ id: result.accountId, name_ciphertext: expect.any(String), created_at: new Date(1_000) });
  expect(await decryptAccountName(keyring, account.name_ciphertext)).toBe("Ana Pires");
  expect(result.identifierId).toMatch(/^[0-9a-f-]{36}$/);
  expect(result.authenticationMethodId).toMatch(/^[0-9a-f-]{36}$/);
});

test("gets the Index Role of the Application named, when it exists", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const application = await memory.database
    .insertInto("application")
    .values({ identifier: "shop", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const role = await memory.database
    .insertInto("role")
    .values({ application_id: application.id, identifier: "shop-index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  // The Application's Index Role is told by its type, never by its identifier.
  await memory.database.insertInto("role").values({ application_id: application.id, identifier: "index" }).execute();
  await memory.database.insertInto("role_index").values({ role_id: role.id, application_id: application.id }).execute();
  const { contactId } = await findOrCreateEmailContact(memory.database, keyring, "bea@example.com");
  const result = await createAccount(memory.database, {
    keyring,
    name: "Bea",
    identifier: "bea",
    contactId,
    applicationIdentifier: "shop",
  });
  const given = await memory.database.selectFrom("account_role").select(["account_id", "role_id"]).execute();
  expect(given).toEqual([{ account_id: result.created ? result.accountId : "", role_id: role.id }]);
  const other = await findOrCreateEmailContact(memory.database, keyring, "cid@example.com");
  expect(
    (
      await createAccount(memory.database, {
        keyring,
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
  const { contactId } = await findOrCreateEmailContact(memory.database, keyring, "bea@example.com");
  expect(await createAccount(memory.database, { keyring, name: "", identifier: "bea", contactId })).toEqual({
    created: false,
    reason: "name",
  });
  expect(await createAccount(memory.database, { keyring, name: "Bea", identifier: "-", contactId })).toEqual({
    created: false,
    reason: "identifier-invalid",
  });
  expect(await createAccount(memory.database, { keyring, name: "Bea", identifier: "ANA", contactId })).toEqual({
    created: false,
    reason: "identifier-taken",
  });
  const ana = await memory.database
    .selectFrom("email")
    .select("contact_id")
    .where("address_index", "=", await emailAddressIndex(keyring, "ana@example.com"))
    .executeTakeFirstOrThrow();
  expect(
    await createAccount(memory.database, { keyring, name: "Bea", identifier: "bea", contactId: ana.contact_id }),
  ).toEqual({
    created: false,
    reason: "contact-taken",
  });
  const names = await memory.database.selectFrom("account").select("name_ciphertext").execute();
  expect(await Promise.all(names.map(({ name_ciphertext }) => decryptAccountName(keyring, name_ciphertext)))).toEqual([
    "ana",
  ]);
});

test("an identifier held by a Punishment of someone else is refused", async () => {
  const owner = await createTestAccount(memory.database, "owner");
  const identifier = await memory.database
    .insertInto("identifier")
    .values(await encryptIdentifierValue(keyring, "held"))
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
    punishment: "warning",
  });
  const issuedPunishmentId = await issueTestPunishment(memory.database, { rule, identifierIds: [identifier.id] });
  const { contactId } = await findOrCreateEmailContact(memory.database, keyring, "bea@example.com");
  expect(await createAccount(memory.database, { keyring, name: "Bea", identifier: "held", contactId })).toEqual({
    created: false,
    reason: "identifier-punishment",
  });
  await memory.database
    .insertInto("issued_punishment_contact")
    .values({ issued_punishment_id: issuedPunishmentId, contact_id: contactId })
    .execute();
  expect((await createAccount(memory.database, { keyring, name: "Bea", identifier: "held", contactId })).created).toBe(
    true,
  );
});

test("any other failure is thrown, storing nothing", async () => {
  await expect(
    createAccount(memory.database, {
      keyring,
      name: "Bea",
      identifier: "bea",
      contactId: "00000000-0000-7000-8000-000000000000",
    }),
  ).rejects.toThrow();
  expect(await memory.database.selectFrom("account").select("id").execute()).toEqual([]);
});
