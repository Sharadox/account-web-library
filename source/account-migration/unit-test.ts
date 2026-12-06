import { sql, type Kysely } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountMigrations, migrateAccount } from "@sharadox/account-web-library/account-migration";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

/** What a statement fails with: the constraint's name, the error code, or "none". */
const failure = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (error) {
    const { code, constraint, message } = error as { code?: string; constraint?: string; message: string };
    return constraint ?? `${code}: ${message}`;
  }
  return "none";
};

/** A contact with its email, outside any account. */
const contact = async (database: Kysely<AccountServerDatabase>, address: string) => {
  const { id } = await database.insertInto("contact").defaultValues().returning("id").executeTakeFirstOrThrow();
  await database.insertInto("email").values({ contact_id: id, address }).execute();
  return id;
};

/** A whole account (identifier, an email as a contact method), in one transaction. */
const account = (value: string) =>
  memory.database.transaction().execute(async (transaction) => {
    const { id } = await transaction
      .insertInto("account")
      .values({ name: "A Person" })
      .returning("id")
      .executeTakeFirstOrThrow();
    const identifier = await transaction
      .insertInto("identifier")
      .values({ value })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("account_identifier")
      .values({ account_id: id, identifier_id: identifier.id })
      .execute();
    const contactId = await contact(transaction, `${value.toLowerCase()}@example.com`);
    const link = await transaction
      .insertInto("account_contact")
      .values({ account_id: id, contact_id: contactId })
      .returning("id")
      .executeTakeFirstOrThrow();
    const method = await transaction
      .insertInto("authentication_method")
      .values({ account_id: id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("contact_authentication_method")
      .values({ authentication_method_id: method.id, account_contact_id: link.id })
      .execute();
    return { accountId: id, identifierId: identifier.id, contactId, linkId: link.id, methodId: method.id };
  });

test("applies once, tracked in its own table, creating exactly the model's tables", async () => {
  expect(await migrateAccount(memory.database)).toEqual([]);
  expect(accountMigrations.map(({ name }) => name)).toEqual(["0001-account-model"]);
  const tables = await sql<{
    name: string;
  }>`select table_name as name from information_schema.tables where table_schema = 'public' order by 1`.execute(
    memory.database,
  );
  expect(tables.rows.map(({ name }) => name)).toEqual([
    "access",
    "access_action",
    "access_application",
    "account",
    "account_authorization_group",
    "account_avatar",
    "account_contact",
    "account_identifier",
    "account_migration",
    "action",
    "application",
    "application_address",
    "application_secret",
    "authentication_code",
    "authentication_method",
    "authenticator_application",
    "authorization_code",
    "authorization_group",
    "authorization_group_action",
    "communication_disabled",
    "contact",
    "contact_authentication_method",
    "device_authentication_method",
    "email",
    "file",
    "identifier",
    "notification",
    "notification_read",
    "penalty",
    "penalty_contact",
    "penalty_identifier",
    "penalty_review",
    "penalty_review_decision",
    "protection_migration",
    "rate_limit_bucket",
    "rule",
    "rule_ban",
    "spending_cap_usage",
    "used_challenge",
  ]);
});

test("ids are UUIDv7, made by the database", async () => {
  const { accountId } = await account("ana");
  expect(accountId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  expect(
    await failure(() =>
      memory.database.insertInto("contact").values({ id: "00000000-0000-4000-8000-000000000000" }).execute(),
    ),
  ).toBe("contact_id_check");
});

test("an account needs exactly one identifier and a contact authentication method, checked at commit", async () => {
  expect(await failure(() => memory.database.insertInto("account").values({ name: "Alone" }).execute())).toMatch(
    /an account needs an identifier/,
  );
  expect(
    await failure(() =>
      memory.database.transaction().execute(async (transaction) => {
        const { id } = await transaction
          .insertInto("account")
          .values({ name: "No Contact" })
          .returning("id")
          .executeTakeFirstOrThrow();
        const identifier = await transaction
          .insertInto("identifier")
          .values({ value: "nobody" })
          .returning("id")
          .executeTakeFirstOrThrow();
        await transaction
          .insertInto("account_identifier")
          .values({ account_id: id, identifier_id: identifier.id })
          .execute();
      }),
    ),
  ).toMatch(/an account needs a contact authentication method/);
  const ana = await account("ana");
  expect(
    await failure(() =>
      memory.database
        .insertInto("identifier")
        .values({ value: "second" })
        .returning("id")
        .executeTakeFirstOrThrow()
        .then(({ id }) =>
          memory.database
            .insertInto("account_identifier")
            .values({ account_id: ana.accountId, identifier_id: id })
            .execute(),
        ),
    ),
  ).toBe("account_identifier_account_id_key");
  expect(
    await failure(() =>
      memory.database.deleteFrom("account_identifier").where("account_id", "=", ana.accountId).execute(),
    ),
  ).toMatch(/needs an identifier/);
  expect(
    await failure(() => memory.database.deleteFrom("account_contact").where("id", "=", ana.linkId).execute()),
  ).toMatch(/needs a contact authentication method/);
  // Deleting the account takes its links; the Identifier and Contact themselves stay.
  await memory.database.deleteFrom("account").where("id", "=", ana.accountId).execute();
  expect(await memory.database.selectFrom("identifier").select("value").orderBy("value").execute()).toEqual([
    { value: "ana" },
    { value: "second" },
  ]);
  expect(await memory.database.selectFrom("email").select("address").execute()).toEqual([
    { address: "ana@example.com" },
  ]);
  expect(await memory.database.selectFrom("authentication_method").selectAll().execute()).toEqual([]);
});

test("identifiers and emails are unique without regard to case, and keep their shapes", async () => {
  await account("Ana");
  expect(await failure(() => memory.database.insertInto("identifier").values({ value: "ANA" }).execute())).toBe(
    "identifier_value_key",
  );
  expect(await failure(() => memory.database.insertInto("identifier").values({ value: "a--b" }).execute())).toBe(
    "identifier_value_check",
  );
  expect(await failure(() => contact(memory.database, "Big@Example.com"))).toBe("email_address_check");
  expect(await failure(() => contact(memory.database, "ana@example.com"))).toBe("email_address_key");
});

test("a method goes with its contact or device, and a contact method stays within its account", async () => {
  const ana = await account("ana");
  const bea = await account("bea");
  expect(
    await failure(() =>
      memory.database.transaction().execute(async (transaction) => {
        const method = await transaction
          .insertInto("authentication_method")
          .values({ account_id: ana.accountId })
          .returning("id")
          .executeTakeFirstOrThrow();
        await transaction
          .insertInto("contact_authentication_method")
          .values({ authentication_method_id: method.id, account_contact_id: bea.linkId })
          .execute();
      }),
    ),
  ).toMatch(/belong to one account/);
  const device = await memory.database.transaction().execute(async (transaction) => {
    const method = await transaction
      .insertInto("authentication_method")
      .values({ account_id: ana.accountId, required: true })
      .returning("id")
      .executeTakeFirstOrThrow();
    const part = await transaction
      .insertInto("device_authentication_method")
      .values({ authentication_method_id: method.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    return transaction
      .insertInto("authenticator_application")
      .values({ device_authentication_method_id: part.id, secret_ciphertext: "v1.x.y" })
      .returning(["id", "last_used_step"])
      .executeTakeFirstOrThrow();
  });
  expect(device.last_used_step).toBe(-1);
  await memory.database.deleteFrom("authenticator_application").where("id", "=", device.id).execute();
  const methods = await memory.database
    .selectFrom("authentication_method")
    .select("id")
    .where("account_id", "=", ana.accountId)
    .execute();
  expect(methods).toEqual([{ id: ana.methodId }]);
});

test("a penalty keeps its identifier and contacts; a penalty has at most two reviews", async () => {
  const ana = await account("ana");
  const { id: applicationId } = await memory.database
    .insertInto("application")
    .values({ key: "shop", owner_account_id: ana.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule = await memory.database
    .insertInto("rule")
    .values({ application_id: applicationId, key: "spam" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const penalty = await memory.database
    .insertInto("penalty")
    .values({ rule_id: rule.id, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("penalty_identifier")
    .values({ penalty_id: penalty.id, identifier_id: ana.identifierId })
    .execute();
  await memory.database
    .insertInto("penalty_contact")
    .values({ penalty_id: penalty.id, contact_id: ana.contactId })
    .execute();
  await memory.database.deleteFrom("application").execute();
  // The application took its rules and penalties with it; a new one to test the restriction.
  const again = await memory.database
    .insertInto("application")
    .values({ key: "shop", owner_account_id: ana.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rule2 = await memory.database
    .insertInto("rule")
    .values({ application_id: again.id, key: "spam" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const penalty2 = await memory.database
    .insertInto("penalty")
    .values({ rule_id: rule2.id, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("penalty_identifier")
    .values({ penalty_id: penalty2.id, identifier_id: ana.identifierId })
    .execute();
  await memory.database
    .insertInto("penalty_contact")
    .values({ penalty_id: penalty2.id, contact_id: ana.contactId })
    .execute();
  expect(await failure(() => memory.database.deleteFrom("identifier").execute())).toBe(
    "penalty_identifier_identifier_id_fkey",
  );
  expect(await failure(() => memory.database.deleteFrom("contact").execute())).toBe("penalty_contact_contact_id_fkey");
  await memory.database.insertInto("penalty_review").values({ penalty_id: penalty2.id, statement: "One" }).execute();
  await memory.database.insertInto("penalty_review").values({ penalty_id: penalty2.id, statement: "Two" }).execute();
  expect(
    await failure(() =>
      memory.database.insertInto("penalty_review").values({ penalty_id: penalty2.id, statement: "Three" }).execute(),
    ),
  ).toMatch(/at most two reviews/);
});

test("a group grants only its application's actions; authentication code communications can't be disabled", async () => {
  const ana = await account("ana");
  const [shop, blog] = await memory.database
    .insertInto("application")
    .values([
      { key: "shop", owner_account_id: ana.accountId },
      { key: "blog", owner_account_id: ana.accountId },
    ])
    .returning("id")
    .execute();
  const group = await memory.database
    .insertInto("authorization_group")
    .values({ application_id: shop!.id, key: "index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const action = await memory.database
    .insertInto("action")
    .values({ application_id: blog!.id, key: "post-write" })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(
    await failure(() =>
      memory.database
        .insertInto("authorization_group_action")
        .values({ authorization_group_id: group.id, action_id: action.id })
        .execute(),
    ),
  ).toMatch(/only its own application/);
  expect(
    await failure(() =>
      memory.database
        .insertInto("communication_disabled")
        .values({ account_id: ana.accountId, key: "authentication-code" })
        .execute(),
    ),
  ).toBe("communication_disabled_key_check");
  await memory.database
    .insertInto("communication_disabled")
    .values({ account_id: ana.accountId, key: "contact-added" })
    .execute();
});

test("an avatar's file and account can't go before the avatar row; files keep their application", async () => {
  const ana = await account("ana");
  const application = await memory.database
    .insertInto("application")
    .values({ key: "shop", owner_account_id: ana.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const file = await memory.database
    .insertInto("file")
    .values({
      application_id: application.id,
      area: "account/avatar",
      extension: "png",
      content_type: "image/png",
      byte_size: 10,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database.insertInto("account_avatar").values({ account_id: ana.accountId, file_id: file.id }).execute();
  expect(await failure(() => memory.database.deleteFrom("file").execute())).toBe("account_avatar_file_id_fkey");
  expect(await failure(() => memory.database.deleteFrom("application").execute())).toBe("file_application_id_fkey");
  expect(await failure(() => memory.database.deleteFrom("account").execute())).toMatch(
    /account_avatar_account_id_fkey|file_application_id_fkey/,
  );
  await memory.database.deleteFrom("account_avatar").execute();
  await memory.database.deleteFrom("file").execute();
  await memory.database.deleteFrom("account").execute();
  expect(await memory.database.selectFrom("application").selectAll().execute()).toEqual([]);
});
