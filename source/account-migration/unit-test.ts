import { sql, type Kysely } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import { migrate } from "@sharadox/database-web-library/migration";
import { migrateProtection } from "@sharadox/protection-web-library/protection-migration";
import {
  ACCOUNT_MIGRATION_TABLE,
  accountMigrations,
  migrateAccount,
} from "@sharadox/account-web-library/account-migration";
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
  expect(accountMigrations.map(({ name }) => name)).toEqual([
    "0001-account-model",
    "0002-punishment-and-identifier",
    "0003-language-and-kind",
    "0004-communication-type-and-contact",
    "0005-index-schema",
    "0006-punishment-lifted",
  ]);
  const tables = await sql<{
    name: string;
  }>`select table_name as name from information_schema.tables where table_schema = 'index' order by 1`.execute(
    memory.database,
  );
  expect(tables.rows.map(({ name }) => name)).toEqual([
    "access",
    "access_action",
    "account",
    "account_activity",
    "account_authorization_group",
    "account_avatar",
    "account_contact",
    "account_identifier",
    "account_language",
    "account_migration",
    "action",
    "application",
    "application_account",
    "application_address",
    "application_communication",
    "application_communication_disabled",
    "application_communication_read",
    "application_language",
    "application_secret",
    "authentication_code",
    "authentication_method",
    "authentication_required_action",
    "authenticator_application",
    "authorization_code",
    "authorization_group",
    "authorization_group_action",
    "branch",
    "communication",
    "communication_communication_type",
    "communication_type",
    "contact",
    "contact_authentication_method",
    "contact_communication_disabled",
    "device_authentication_method",
    "email",
    "file",
    "file_area",
    "file_thing",
    "file_type",
    "identifier",
    "inactivity_warning",
    "inactivity_warning_stage",
    "language",
    "protection_migration",
    "punishment",
    "punishment_contact",
    "punishment_identifier",
    "punishment_review",
    "punishment_review_decision",
    "punishment_review_outcome",
    "punishment_type",
    "rate_limit_bucket",
    "required_authentication_method",
    "required_communication",
    "rule",
    "rule_punishment",
    "spending_cap_usage",
    "used_challenge",
  ]);
  const identifiers = (table: "language" | "communication" | "punishment_review_outcome" | "communication_type") =>
    memory.database
      .selectFrom(table)
      .select("identifier")
      .orderBy("identifier")
      .execute()
      .then((rows) => rows.map(({ identifier }) => identifier));
  expect(await identifiers("language")).toEqual(["en"]);
  expect(await identifiers("communication")).toEqual([
    "authentication-code",
    "contact-added",
    "inactivity-warning",
    "punishment-issued",
    "punishment-lifted",
    "punishment-review-decided",
  ]);
  expect(await identifiers("punishment_review_outcome")).toEqual(["upheld"]);
  expect(await identifiers("communication_type")).toEqual(["application", "contact"]);
  // Every Communication goes on every type, but Authentication Codes only to Contacts.
  expect(
    await memory.database
      .selectFrom("communication_communication_type")
      .innerJoin("communication", "communication.id", "communication_communication_type.communication_id")
      .innerJoin(
        "communication_type",
        "communication_type.id",
        "communication_communication_type.communication_type_id",
      )
      .select(["communication.identifier as communication", "communication_type.identifier as type"])
      .orderBy("communication.identifier")
      .orderBy("communication_type.identifier")
      .execute(),
  ).toEqual([
    { communication: "authentication-code", type: "contact" },
    { communication: "contact-added", type: "application" },
    { communication: "contact-added", type: "contact" },
    { communication: "inactivity-warning", type: "application" },
    { communication: "inactivity-warning", type: "contact" },
    { communication: "punishment-issued", type: "application" },
    { communication: "punishment-issued", type: "contact" },
    { communication: "punishment-lifted", type: "application" },
    { communication: "punishment-lifted", type: "contact" },
    { communication: "punishment-review-decided", type: "application" },
    { communication: "punishment-review-decided", type: "contact" },
  ]);
  // No name keeps the old word (tables, columns, constraints, indexes, functions), and none is cut at 63 characters.
  const long = await sql<{ name: string }>`select conname as name from pg_constraint
    where connamespace = 'index'::regnamespace and conname like '%communication%'
      and conname not like '%_not_null' and length(conname) >= 63`.execute(memory.database);
  expect(long.rows).toEqual([]);
  const old = await sql<{ name: string }>`select name from (
      select table_name as name from information_schema.tables where table_schema = 'index'
      union all select column_name from information_schema.columns where table_schema = 'index'
      union all select conname from pg_constraint where connamespace = 'index'::regnamespace
      union all select indexname from pg_indexes where schemaname = 'index'
      union all select proname from pg_proc where pronamespace = 'index'::regnamespace
    ) names where name like '%notification%'`.execute(memory.database);
  expect(old.rows).toEqual([]);
  expect(
    await memory.database
      .selectFrom("required_communication")
      .innerJoin("communication", "communication.id", "required_communication.communication_id")
      .select("communication.identifier")
      .orderBy("communication.identifier")
      .execute(),
  ).toEqual([{ identifier: "authentication-code" }]);
  expect(
    await memory.database
      .selectFrom("inactivity_warning_stage")
      .select(["identifier", "months_before_deletion"])
      .orderBy("months_before_deletion", "desc")
      .execute(),
  ).toEqual([
    { identifier: "six-months", months_before_deletion: 6 },
    { identifier: "three-months", months_before_deletion: 3 },
    { identifier: "one-month", months_before_deletion: 1 },
  ]);
  expect(
    await memory.database
      .selectFrom("file_type")
      .select(["identifier", "content_type", "extension"])
      .orderBy("identifier")
      .execute(),
  ).toEqual([
    { identifier: "avif", content_type: "image/avif", extension: "avif" },
    { identifier: "gif", content_type: "image/gif", extension: "gif" },
    { identifier: "jpeg", content_type: "image/jpeg", extension: "jpg" },
    { identifier: "png", content_type: "image/png", extension: "png" },
    { identifier: "svg", content_type: "image/svg+xml", extension: "svg" },
    { identifier: "webp", content_type: "image/webp", extension: "webp" },
  ]);
  expect(await memory.database.selectFrom("punishment_type").select("identifier").execute()).toEqual([
    { identifier: "ban" },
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
      .values({ account_id: ana.accountId })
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

/** The id of a kind's row, by its identifier. */
const kind = (
  table:
    | "language"
    | "communication"
    | "communication_type"
    | "punishment_review_outcome"
    | "inactivity_warning_stage"
    | "branch"
    | "file_area"
    | "file_thing"
    | "file_type",
  identifier: string,
) =>
  memory.database
    .selectFrom(table)
    .select("id")
    .where("identifier", "=", identifier)
    .executeTakeFirstOrThrow()
    .then(({ id }) => id);

/** An application owned by an account, with a Rule carrying a Ban of the given length. */
const application = async (ownerAccountId: string, identifier = "shop") => {
  const { id } = await memory.database
    .insertInto("application")
    .values({ identifier, owner_account_id: ownerAccountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  return id;
};
const banType = () =>
  memory.database
    .selectFrom("punishment_type")
    .select("id")
    .where("identifier", "=", "ban")
    .executeTakeFirstOrThrow()
    .then(({ id }) => id);

test("a punishment keeps its identifier and contacts, has a type its rule carries, and at most two reviews", async () => {
  const ana = await account("ana");
  const applicationId = await application(ana.accountId);
  const ban = await banType();
  const rule = await memory.database
    .insertInto("rule")
    .values({ application_id: applicationId, identifier: "spam" })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(
    await failure(() =>
      memory.database.insertInto("punishment").values({ rule_id: rule.id, punishment_type_id: ban }).execute(),
    ),
  ).toBe("punishment_rule_punishment_fkey");
  expect(
    await failure(() =>
      memory.database
        .insertInto("rule_punishment")
        .values({ rule_id: rule.id, punishment_type_id: ban, duration_seconds: 0 })
        .execute(),
    ),
  ).toBe("rule_punishment_duration_seconds_check");
  await memory.database
    .insertInto("rule_punishment")
    .values({ rule_id: rule.id, punishment_type_id: ban, duration_seconds: null })
    .execute();
  expect(
    await failure(() =>
      memory.database.insertInto("rule_punishment").values({ rule_id: rule.id, punishment_type_id: ban }).execute(),
    ),
  ).toBe("rule_punishment_rule_id_punishment_type_id_key");
  const punishment = await memory.database
    .insertInto("punishment")
    .values({ rule_id: rule.id, punishment_type_id: ban, ends_at: null })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("punishment_identifier")
    .values({ punishment_id: punishment.id, identifier_id: ana.identifierId })
    .execute();
  await memory.database
    .insertInto("punishment_contact")
    .values({ punishment_id: punishment.id, contact_id: ana.contactId })
    .execute();
  expect(await failure(() => memory.database.deleteFrom("identifier").execute())).toBe(
    "punishment_identifier_identifier_id_fkey",
  );
  expect(await failure(() => memory.database.deleteFrom("contact").execute())).toBe(
    "punishment_contact_contact_id_fkey",
  );
  await memory.database
    .insertInto("punishment_review")
    .values({ punishment_id: punishment.id, statement: "One" })
    .execute();
  const second = await memory.database
    .insertInto("punishment_review")
    .values({ punishment_id: punishment.id, statement: "Two" })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(
    await failure(() =>
      memory.database
        .insertInto("punishment_review")
        .values({ punishment_id: punishment.id, statement: "Three" })
        .execute(),
    ),
  ).toMatch(/at most two reviews/);
  await memory.database
    .insertInto("punishment_review_decision")
    .values({
      punishment_review_id: second.id,
      punishment_review_outcome_id: await kind("punishment_review_outcome", "upheld"),
    })
    .execute();
  expect(
    await failure(() =>
      memory.database
        .insertInto("punishment")
        .values({ rule_id: rule.id, punishment_type_id: ban, created_at: new Date(10_000), ends_at: new Date(5000) })
        .execute(),
    ),
  ).toBe("punishment_check");
  // The Rule no longer carrying the Ban takes its Ban punishments with it.
  await memory.database.deleteFrom("rule_punishment").execute();
  expect(await memory.database.selectFrom("punishment").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("punishment_review").selectAll().execute()).toEqual([]);
});

test("identifiers are unique without regard to case in their scope; system ones are kebab-case", async () => {
  const ana = await account("ana");
  const shop = await application(ana.accountId, "Shop");
  expect(await failure(() => application(ana.accountId, "SHOP"))).toBe("application_identifier_key");
  expect(await failure(() => application(ana.accountId, " shop"))).toBe("application_identifier_check");
  expect(await failure(() => application(ana.accountId, ""))).toBe("application_identifier_check");
  expect(await failure(() => application(ana.accountId, "a\tb"))).toBe("application_identifier_check");
  const blog = await application(ana.accountId, "Blog Posts");
  for (const table of ["action", "authorization_group", "rule"] as const) {
    await memory.database.insertInto(table).values({ application_id: shop, identifier: "Write Posts" }).execute();
    await memory.database.insertInto(table).values({ application_id: blog, identifier: "write posts" }).execute();
    expect(
      await failure(() =>
        memory.database.insertInto(table).values({ application_id: shop, identifier: "WRITE POSTS" }).execute(),
      ),
    ).toBe(`${table}_identifier_key`);
    expect(
      await failure(() =>
        memory.database
          .insertInto(table)
          .values({ application_id: shop, identifier: "x".repeat(101) })
          .execute(),
      ),
    ).toBe(`${table}_identifier_check`);
  }
  expect(
    await failure(() => memory.database.insertInto("punishment_type").values({ identifier: "Ban" }).execute()),
  ).toBe("punishment_type_identifier_check");
  expect(
    await failure(() => memory.database.insertInto("punishment_type").values({ identifier: "ban" }).execute()),
  ).toBe("punishment_type_identifier_key");
});

test("every kind is a table of identifiers unique without regard to case; languages are BCP 47", async () => {
  for (const table of [
    "communication_type",
    "communication",
    "punishment_review_outcome",
    "file_area",
    "file_thing",
  ] as const) {
    await memory.database.insertInto(table).values({ identifier: "some-kind" }).execute();
    expect(await failure(() => memory.database.insertInto(table).values({ identifier: "some-kind" }).execute())).toBe(
      `${table}_identifier_key`,
    );
    expect(await failure(() => memory.database.insertInto(table).values({ identifier: "Some Kind" }).execute())).toBe(
      `${table}_identifier_check`,
    );
  }
  expect(
    await failure(() =>
      memory.database
        .insertInto("inactivity_warning_stage")
        .values({ identifier: "Two-Months", months_before_deletion: 2 })
        .execute(),
    ),
  ).toBe("inactivity_warning_stage_identifier_check");
  expect(
    await failure(() =>
      memory.database
        .insertInto("inactivity_warning_stage")
        .values({ identifier: "two-months", months_before_deletion: 24 })
        .execute(),
    ),
  ).toBe("inactivity_warning_stage_months_before_deletion_check");
  expect(
    await failure(() =>
      memory.database
        .insertInto("inactivity_warning_stage")
        .values({ identifier: "half-year", months_before_deletion: 6 })
        .execute(),
    ),
  ).toBe("inactivity_warning_stage_months_before_deletion_key");
  await memory.database.insertInto("language").values({ identifier: "pt-PT" }).execute();
  expect(await failure(() => memory.database.insertInto("language").values({ identifier: "PT-pt" }).execute())).toBe(
    "language_identifier_key",
  );
  for (const identifier of ["portuguese", "pt_PT", "p", "pt-", "x".repeat(36)])
    expect(await failure(() => memory.database.insertInto("language").values({ identifier }).execute())).toBe(
      "language_identifier_check",
    );
  await memory.database.insertInto("language").values({ identifier: "zh-Hant-TW" }).execute();
  await memory.database.insertInto("branch").values({ identifier: "feature.development" }).execute();
  for (const identifier of ["Index", "a..b", "x".repeat(101)])
    expect(await failure(() => memory.database.insertInto("branch").values({ identifier }).execute())).toBe(
      "branch_identifier_check",
    );
  expect(
    await failure(() =>
      memory.database
        .insertInto("file_type")
        .values({ identifier: "portable", content_type: "IMAGE/PNG", extension: "png" })
        .execute(),
    ),
  ).toBe("file_type_content_type_check");
  expect(
    await failure(() =>
      memory.database
        .insertInto("file_type")
        .values({ identifier: "portable", content_type: "image/png", extension: "png" })
        .execute(),
    ),
  ).toBe("file_type_content_type_key");
});

test("the bell's Communications have a Communication on the application type; only a required one can't be turned off", async () => {
  const ana = await account("ana");
  const inactivity = await kind("communication", "inactivity-warning");
  const code = await kind("communication", "authentication-code");
  const shop = await application(ana.accountId);
  // The bell and its switch belong to an Application Account.
  expect(
    await failure(() =>
      memory.database
        .insertInto("application_communication")
        .values({ account_id: ana.accountId, application_id: shop, communication_id: inactivity })
        .execute(),
    ),
  ).toBe("application_communication_application_account");
  await memory.database
    .insertInto("application_account")
    .values({ account_id: ana.accountId, application_id: shop })
    .execute();
  await memory.database
    .insertInto("application_communication")
    .values({ account_id: ana.accountId, application_id: shop, communication_id: inactivity })
    .execute();
  // Authentication Codes only go to Contacts: never in the bell.
  expect(
    await failure(() =>
      memory.database
        .insertInto("application_communication")
        .values({ account_id: ana.accountId, application_id: shop, communication_id: code })
        .execute(),
    ),
  ).toMatch(/a communication goes only on its types/);
  // Turned off in the application, and for one Contact, each once.
  await memory.database
    .insertInto("application_communication_disabled")
    .values({ account_id: ana.accountId, application_id: shop, communication_id: inactivity })
    .execute();
  expect(
    await failure(() =>
      memory.database
        .insertInto("application_communication_disabled")
        .values({ account_id: ana.accountId, application_id: shop, communication_id: inactivity })
        .execute(),
    ),
  ).toBe("application_communication_disabled_key");
  await memory.database
    .insertInto("contact_communication_disabled")
    .values({ account_contact_id: ana.linkId, communication_id: inactivity })
    .execute();
  expect(
    await failure(() =>
      memory.database
        .insertInto("contact_communication_disabled")
        .values({ account_contact_id: ana.linkId, communication_id: inactivity })
        .execute(),
    ),
  ).toBe("contact_communication_disabled_key");
  // contact-added can be turned off now; Authentication Codes never.
  const added = await kind("communication", "contact-added");
  await memory.database
    .insertInto("contact_communication_disabled")
    .values({ account_contact_id: ana.linkId, communication_id: added })
    .execute();
  expect(
    await failure(() =>
      memory.database
        .insertInto("contact_communication_disabled")
        .values({ account_contact_id: ana.linkId, communication_id: code })
        .execute(),
    ),
  ).toMatch(/a required communication can't be turned off/);
  expect(
    await failure(() =>
      memory.database
        .insertInto("application_communication_disabled")
        .values({ account_id: ana.accountId, application_id: shop, communication_id: code })
        .execute(),
    ),
  ).toMatch(/a required communication can't be turned off/);
  // A new Communication goes on every type.
  const welcome = await memory.database
    .insertInto("communication")
    .values({ identifier: "welcome" })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(
    await memory.database
      .selectFrom("communication_communication_type")
      .select("communication_type_id")
      .where("communication_id", "=", welcome.id)
      .execute(),
  ).toHaveLength(2);
  // Making a communication required turns it back on for everyone, on every type.
  await memory.database.insertInto("required_communication").values({ communication_id: inactivity }).execute();
  expect(await memory.database.selectFrom("application_communication_disabled").selectAll().execute()).toEqual([]);
  expect(
    await memory.database.selectFrom("contact_communication_disabled").select("communication_id").execute(),
  ).toEqual([{ communication_id: added }]);
  // A Contact that goes (with its account here) takes its settings with it.
  await memory.database.deleteFrom("account").where("id", "=", ana.accountId).execute();
  expect(await memory.database.selectFrom("contact_communication_disabled").selectAll().execute()).toEqual([]);
  const bruno = await account("bruno");
  const bar = await application(bruno.accountId, "bar");
  await memory.database
    .insertInto("application_account")
    .values({ account_id: bruno.accountId, application_id: bar })
    .execute();
  await memory.database
    .insertInto("application_communication")
    .values({ account_id: bruno.accountId, application_id: bar, communication_id: added })
    .execute();
  const entry = await memory.database.selectFrom("application_communication").select("id").executeTakeFirstOrThrow();
  await memory.database
    .insertInto("application_communication_read")
    .values({ application_communication_id: entry.id })
    .execute();
  await memory.database.deleteFrom("communication").execute();
  expect(await memory.database.selectFrom("application_communication").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("application_communication_read").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("required_communication").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("communication_communication_type").selectAll().execute()).toEqual([]);
});

test("an account has an Application Account in each Application it uses; it takes what it has there with it", async () => {
  const ana = await account("ana");
  const bea = await account("bea");
  const shop = await application(ana.accountId);
  const blog = await application(ana.accountId, "blog");
  const accounts = () =>
    memory.database
      .selectFrom("application_account")
      .select(["account_id", "application_id"])
      .orderBy("account_id")
      .orderBy("application_id")
      .execute();
  // Using an Application makes it: a membership, an Access, a code of Sign In with…; once.
  const group = await memory.database
    .insertInto("authorization_group")
    .values({ application_id: shop, identifier: "index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("account_authorization_group")
    .values({ account_id: bea.accountId, authorization_group_id: group.id })
    .execute();
  await memory.database
    .insertInto("access")
    .values({ account_id: bea.accountId, application_id: shop, token_hash: "one" })
    .execute();
  await memory.database
    .insertInto("authorization_code")
    .values({
      account_id: bea.accountId,
      application_id: blog,
      code_hash: "code",
      code_challenge: "a".repeat(43),
      expires_at: new Date(9_000_000_000_000),
    })
    .execute();
  expect(await accounts()).toEqual(
    [
      { account_id: bea.accountId, application_id: shop },
      { account_id: bea.accountId, application_id: blog },
    ].sort((one, other) => one.application_id.localeCompare(other.application_id)),
  );
  const inactivity = await kind("communication", "inactivity-warning");
  await memory.database
    .insertInto("application_communication")
    .values({ account_id: bea.accountId, application_id: shop, communication_id: inactivity })
    .execute();
  await memory.database
    .insertInto("application_communication_disabled")
    .values({ account_id: bea.accountId, application_id: shop, communication_id: inactivity })
    .execute();
  await memory.database
    .insertInto("application_communication_disabled")
    .values({ account_id: bea.accountId, application_id: blog, communication_id: inactivity })
    .execute();
  // Deleting the shop one takes its membership, Access, bell and switch; the blog's stay, and so does the account.
  await memory.database
    .deleteFrom("application_account")
    .where("account_id", "=", bea.accountId)
    .where("application_id", "=", shop)
    .execute();
  expect(await accounts()).toEqual([{ account_id: bea.accountId, application_id: blog }]);
  expect(await memory.database.selectFrom("account_authorization_group").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("access").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("application_communication").selectAll().execute()).toEqual([]);
  expect(
    await memory.database.selectFrom("application_communication_disabled").select("application_id").execute(),
  ).toEqual([{ application_id: blog }]);
  expect(await memory.database.selectFrom("authorization_code").select("application_id").execute()).toEqual([
    { application_id: blog },
  ]);
  // Deleting the account or the Application takes it too.
  await memory.database.deleteFrom("application").where("id", "=", blog).execute();
  expect(await accounts()).toEqual([]);
  await memory.database
    .insertInto("access")
    .values({ account_id: bea.accountId, application_id: shop, token_hash: "two" })
    .execute();
  await memory.database.deleteFrom("account").where("id", "=", bea.accountId).execute();
  expect(await accounts()).toEqual([]);
});

test("a required method, an action needing authentication and an account's language are rows of their own", async () => {
  const ana = await account("ana");
  await memory.database
    .insertInto("required_authentication_method")
    .values({ authentication_method_id: ana.methodId })
    .execute();
  expect(
    await failure(() =>
      memory.database
        .insertInto("required_authentication_method")
        .values({ authentication_method_id: ana.methodId })
        .execute(),
    ),
  ).toBe("required_authentication_method_authentication_method_id_key");
  const shop = await application(ana.accountId);
  const action = await memory.database
    .insertInto("action")
    .values({ application_id: shop, identifier: "order-refund" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database.insertInto("authentication_required_action").values({ action_id: action.id }).execute();
  const english = await kind("language", "en");
  const { id: portuguese } = await memory.database
    .insertInto("language")
    .values({ identifier: "pt-PT" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("application_language")
    .values([
      { application_id: shop, language_id: english },
      { application_id: shop, language_id: portuguese },
    ])
    .execute();
  expect(
    await failure(() =>
      memory.database
        .insertInto("application_language")
        .values({ application_id: shop, language_id: english })
        .execute(),
    ),
  ).toBe("application_language_application_id_language_id_key");
  await memory.database
    .insertInto("account_language")
    .values({ account_id: ana.accountId, language_id: portuguese })
    .execute();
  expect(
    await failure(() =>
      memory.database
        .insertInto("account_language")
        .values({ account_id: ana.accountId, language_id: english })
        .execute(),
    ),
  ).toBe("account_language_account_id_key");
  // A language that goes takes its choices with it (English is used then).
  await memory.database.deleteFrom("language").where("id", "=", portuguese).execute();
  expect(await memory.database.selectFrom("account_language").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("application_language").select("language_id").execute()).toEqual([
    { language_id: english },
  ]);
  await memory.database.deleteFrom("action").execute();
  expect(await memory.database.selectFrom("authentication_required_action").selectAll().execute()).toEqual([]);
  await memory.database.deleteFrom("account").execute();
  expect(await memory.database.selectFrom("required_authentication_method").selectAll().execute()).toEqual([]);
});

test("groups and accesses stay within one application; every access belongs to one", async () => {
  const ana = await account("ana");
  const shop = await application(ana.accountId, "shop");
  const blog = await application(ana.accountId, "blog");
  const group = await memory.database
    .insertInto("authorization_group")
    .values({ application_id: shop, identifier: "index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const action = await memory.database
    .insertInto("action")
    .values({ application_id: blog, identifier: "post-write" })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(
    await failure(() =>
      memory.database
        .insertInto("authorization_group_action")
        .values({ authorization_group_id: group.id, action_id: action.id })
        .execute(),
    ),
  ).toMatch(/its own application/);
  expect(
    await failure(() =>
      sql`insert into access (account_id, token_hash) values (${ana.accountId}, 'x')`.execute(memory.database),
    ),
  ).toMatch(/23502/);
  const access = await memory.database
    .insertInto("access")
    .values({ account_id: ana.accountId, application_id: shop, token_hash: "hash" })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(
    await failure(() =>
      memory.database.insertInto("access_action").values({ access_id: access.id, action_id: action.id }).execute(),
    ),
  ).toMatch(/its own application/);
  await memory.database.deleteFrom("application").where("id", "=", shop).execute();
  expect(await memory.database.selectFrom("access").selectAll().execute()).toEqual([]);
});

test("an account has one activity day and each inactivity warning once", async () => {
  const ana = await account("ana");
  await memory.database
    .insertInto("account_activity")
    .values({ account_id: ana.accountId, active_on: "2026-12-06" })
    .execute();
  expect(
    await failure(() =>
      memory.database
        .insertInto("account_activity")
        .values({ account_id: ana.accountId, active_on: "2026-12-07" })
        .execute(),
    ),
  ).toBe("account_activity_account_id_key");
  const six = await kind("inactivity_warning_stage", "six-months");
  await memory.database
    .insertInto("inactivity_warning")
    .values({ account_id: ana.accountId, inactivity_warning_stage_id: six })
    .execute();
  expect(
    await failure(() =>
      memory.database
        .insertInto("inactivity_warning")
        .values({ account_id: ana.accountId, inactivity_warning_stage_id: six })
        .execute(),
    ),
  ).toBe("inactivity_warning_account_id_inactivity_warning_stage_id_key");
  await memory.database.deleteFrom("account").execute();
  expect(await memory.database.selectFrom("inactivity_warning").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("account_activity").selectAll().execute()).toEqual([]);
});

test("an avatar's file and account can't go before the avatar row; files keep their application and branch", async () => {
  const ana = await account("ana");
  const applicationId = await application(ana.accountId);
  const { id: branchId } = await memory.database
    .insertInto("branch")
    .values({ identifier: "feature.development" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const { id: areaId } = await memory.database
    .insertInto("file_area")
    .values({ identifier: "account" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const { id: thingId } = await memory.database
    .insertInto("file_thing")
    .values({ identifier: "avatar" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const file = await memory.database
    .insertInto("file")
    .values({
      application_id: applicationId,
      branch_id: branchId,
      file_area_id: areaId,
      file_thing_id: thingId,
      file_type_id: await kind("file_type", "png"),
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
  // A file's kinds stay while it does: its object must go first.
  for (const [table, constraint] of [
    ["branch", "file_branch_id_fkey"],
    ["file_area", "file_file_area_id_fkey"],
    ["file_thing", "file_file_thing_id_fkey"],
    ["file_type", "file_file_type_id_fkey"],
  ] as const)
    expect(await failure(() => memory.database.deleteFrom(table).execute())).toBe(constraint);
  await memory.database.deleteFrom("account_avatar").execute();
  await memory.database.deleteFrom("file").execute();
  await memory.database.deleteFrom("branch").execute();
  await memory.database.deleteFrom("account").execute();
  expect(await memory.database.selectFrom("application").selectAll().execute()).toEqual([]);
});

test("0002 carries a database made by 0001 over: penalties become ban punishments, accesses need an application", async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 1), { table: ACCOUNT_MIGRATION_TABLE });
    const run = (query: ReturnType<typeof sql>) => query.execute(old.database);
    const one = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(old.database)).rows[0]!;
    const { id: accountId } = await old.database.transaction().execute(async (transaction) => {
      const created = (
        await sql<{ id: string }>`insert into account (name) values ('Ana') returning id`.execute(transaction)
      ).rows[0]!;
      await sql`with identifier_row as (insert into identifier (value) values ('ana') returning id)
        insert into account_identifier (account_id, identifier_id) select ${created.id}, id from identifier_row`.execute(
        transaction,
      );
      await sql`with contact_row as (insert into contact default values returning id),
        email_row as (insert into email (contact_id, address) select id, 'ana@example.com' from contact_row),
        link as (insert into account_contact (account_id, contact_id) select ${created.id}, id from contact_row returning id),
        method as (insert into authentication_method (account_id) values (${created.id}) returning id)
        insert into contact_authentication_method (authentication_method_id, account_contact_id)
        select method.id, link.id from method, link`.execute(transaction);
      return created;
    });
    const { id: applicationId } = await one<{ id: string }>(
      sql`insert into application (key, owner_account_id) values ('shop', ${accountId}) returning id`,
    );
    await run(
      sql`insert into action (application_id, key) values (${applicationId}, 'penalty-review-request'), (${applicationId}, 'post-write')`,
    );
    const banned = await one<{ id: string }>(
      sql`insert into rule (application_id, key) values (${applicationId}, 'spam') returning id`,
    );
    const plain = await one<{ id: string }>(
      sql`insert into rule (application_id, key) values (${applicationId}, 'rudeness') returning id`,
    );
    await run(sql`insert into rule_ban (rule_id, duration_seconds) values (${banned.id}, 3600)`);
    const identifier = await one<{ id: string }>(sql`select id from identifier`);
    const contact = await one<{ id: string }>(sql`select id from contact`);
    for (const ruleId of [banned.id, plain.id]) {
      const penalty = await one<{ id: string }>(
        sql`insert into penalty (rule_id, ends_at) values (${ruleId}, now() + interval '1 hour') returning id`,
      );
      await run(
        sql`insert into penalty_identifier (penalty_id, identifier_id) values (${penalty.id}, ${identifier.id})`,
      );
      await run(sql`insert into penalty_contact (penalty_id, contact_id) values (${penalty.id}, ${contact.id})`);
      const review = await one<{ id: string }>(
        sql`insert into penalty_review (penalty_id, statement) values (${penalty.id}, 'Please') returning id`,
      );
      await run(sql`insert into penalty_review_decision (penalty_review_id, outcome) values (${review.id}, 'upheld')`);
    }
    const bound = await one<{ id: string }>(
      sql`insert into access (account_id, token_hash) values (${accountId}, 'bound') returning id`,
    );
    await run(sql`insert into access_application (access_id, application_id) values (${bound.id}, ${applicationId})`);
    await run(sql`insert into access (account_id, token_hash) values (${accountId}, 'unbound')`);
    await run(
      sql`insert into file (application_id, area, extension, content_type, byte_size) values (${applicationId}, 'account/avatar', 'png', 'image/png', 10)`,
    );
    await run(sql`insert into notification (account_id, key) values (${accountId}, 'contact-added')`);
    await run(sql`insert into communication_disabled (account_id, key) values (${accountId}, 'contact-added')`);

    expect(await migrate(old.database, accountMigrations.slice(0, 2), { table: ACCOUNT_MIGRATION_TABLE })).toEqual([
      "0002-punishment-and-identifier",
    ]);
    const rows = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(old.database)).rows;
    const database = old.database;
    expect(await database.selectFrom("action").select("identifier").orderBy("identifier").execute()).toEqual([
      { identifier: "post-write" },
      { identifier: "punishment-review-request" },
    ]);
    expect(
      await database
        .selectFrom("rule_punishment")
        .innerJoin("rule", "rule.id", "rule_punishment.rule_id")
        .innerJoin("punishment_type", "punishment_type.id", "rule_punishment.punishment_type_id")
        .select(["rule.identifier as rule", "punishment_type.identifier as type", "duration_seconds"])
        .execute(),
    ).toEqual([{ rule: "spam", type: "ban", duration_seconds: 3600 }]);
    const punishments = await database
      .selectFrom("punishment")
      .innerJoin("rule", "rule.id", "punishment.rule_id")
      .select(["punishment.id", "rule.identifier"])
      .execute();
    expect(punishments.map(({ identifier }) => identifier)).toEqual(["spam"]);
    const punishmentId = punishments[0]!.id;
    expect(await database.selectFrom("punishment_identifier").select("punishment_id").execute()).toEqual([
      { punishment_id: punishmentId },
    ]);
    expect(await database.selectFrom("punishment_contact").select("punishment_id").execute()).toEqual([
      { punishment_id: punishmentId },
    ]);
    expect(await database.selectFrom("punishment_review").select("punishment_id").execute()).toEqual([
      { punishment_id: punishmentId },
    ]);
    expect(await rows(sql`select outcome from punishment_review_decision`)).toEqual([{ outcome: "upheld" }]);
    expect(await database.selectFrom("access").select(["id", "application_id"]).execute()).toEqual([
      { id: bound.id, application_id: applicationId },
    ]);
    expect(await rows(sql`select branch, area, thing from file`)).toEqual([
      { branch: "development", area: "account", thing: "avatar" },
    ]);
    expect(await rows(sql`select identifier from notification`)).toEqual([{ identifier: "contact-added" }]);
    expect(await rows(sql`select identifier from communication_disabled`)).toEqual([{ identifier: "contact-added" }]);
    // The review limit still holds on the renamed table.
    await database
      .insertInto("punishment_review")
      .values({ punishment_id: punishmentId, statement: "Again" })
      .execute();
    expect(
      await failure(() =>
        database.insertInto("punishment_review").values({ punishment_id: punishmentId, statement: "Third" }).execute(),
      ),
    ).toMatch(/at most two reviews/);
  } finally {
    await old.close();
  }
});

test("0003 carries a database made by 0002 over: every kind becomes rows of its own table", async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 2), { table: ACCOUNT_MIGRATION_TABLE });
    const run = (query: ReturnType<typeof sql>) => query.execute(old.database);
    const rows = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(old.database)).rows;
    const { accountId, methodId } = await old.database.transaction().execute(async (transaction) => {
      const created = (
        await sql<{ id: string }>`insert into account (name) values ('Ana') returning id`.execute(transaction)
      ).rows[0]!;
      await sql`with identifier_row as (insert into identifier (value) values ('ana') returning id)
        insert into account_identifier (account_id, identifier_id) select ${created.id}, id from identifier_row`.execute(
        transaction,
      );
      const method = (
        await sql<{ id: string }>`with contact_row as (insert into contact default values returning id),
        email_row as (insert into email (contact_id, address) select id, 'ana@example.com' from contact_row),
        link as (insert into account_contact (account_id, contact_id) select ${created.id}, id from contact_row returning id),
        method as (insert into authentication_method (account_id, required) values (${created.id}, true) returning id)
        insert into contact_authentication_method (authentication_method_id, account_contact_id)
        select method.id, link.id from method, link returning authentication_method_id as id`.execute(transaction)
      ).rows[0]!;
      return { accountId: created.id, methodId: method.id };
    });
    const [application] = await rows<{ id: string }>(
      sql`insert into application (identifier, owner_account_id) values ('shop', ${accountId}) returning id`,
    );
    const applicationId = application!.id;
    await run(sql`insert into action (application_id, identifier, requires_authentication)
      values (${applicationId}, 'order-refund', true), (${applicationId}, 'order-read', false)`);
    const [rule] = await rows<{ id: string }>(
      sql`insert into rule (application_id, identifier) values (${applicationId}, 'spam') returning id`,
    );
    await run(sql`insert into rule_punishment (rule_id, punishment_type_id)
      select ${rule!.id}, id from punishment_type where identifier = 'ban'`);
    const [punishment] = await rows<{ id: string }>(sql`insert into punishment (rule_id, punishment_type_id)
      select rule_id, punishment_type_id from rule_punishment returning id`);
    const [review] = await rows<{ id: string }>(
      sql`insert into punishment_review (punishment_id, statement) values (${punishment!.id}, 'Please') returning id`,
    );
    await run(
      sql`insert into punishment_review_decision (punishment_review_id, outcome) values (${review!.id}, 'upheld')`,
    );
    await run(sql`insert into notification (account_id, identifier)
      values (${accountId}, 'contact-added'), (${accountId}, 'punishment-issued'), (${accountId}, 'punishment-issued')`);
    await run(sql`insert into communication_disabled (account_id, identifier)
      values (${accountId}, 'contact-added'), (${accountId}, 'inactivity-warning'), (${accountId}, 'newsletter')`);
    await run(
      sql`insert into inactivity_warning (account_id, months_left) values (${accountId}, 6), (${accountId}, 3)`,
    );
    await run(sql`insert into file (application_id, branch, area, thing, extension, content_type, byte_size)
      values (${applicationId}, 'development', 'account', 'avatar', 'png', 'image/png', 10),
        (${applicationId}, 'feature.development', 'account', 'avatar', 'pdf', 'application/pdf', 20)`);

    expect(await migrate(old.database, accountMigrations.slice(0, 3), { table: ACCOUNT_MIGRATION_TABLE })).toEqual([
      "0003-language-and-kind",
    ]);
    const database = old.database;
    expect(
      await database.selectFrom("required_authentication_method").select("authentication_method_id").execute(),
    ).toEqual([{ authentication_method_id: methodId }]);
    expect(
      await database
        .selectFrom("authentication_required_action")
        .innerJoin("action", "action.id", "authentication_required_action.action_id")
        .select("action.identifier")
        .execute(),
    ).toEqual([{ identifier: "order-refund" }]);
    expect(
      await database
        .selectFrom("punishment_review_decision")
        .innerJoin(
          "punishment_review_outcome",
          "punishment_review_outcome.id",
          "punishment_review_decision.punishment_review_outcome_id",
        )
        .select("punishment_review_outcome.identifier")
        .execute(),
    ).toEqual([{ identifier: "upheld" }]);
    expect(
      await rows(sql`select type.identifier from notification
        join notification_type type on type.id = notification.notification_type_id order by 1`),
    ).toEqual([
      { identifier: "contact-added" },
      { identifier: "punishment-issued" },
      { identifier: "punishment-issued" },
    ]);
    // contact-added is now required: turning it off is gone; the others stay off.
    expect(
      await rows(sql`select communication.identifier from communication_disabled
        join communication on communication.id = communication_disabled.communication_id order by 1`),
    ).toEqual([{ identifier: "inactivity-warning" }, { identifier: "newsletter" }]);
    expect(
      await database
        .selectFrom("inactivity_warning")
        .innerJoin(
          "inactivity_warning_stage",
          "inactivity_warning_stage.id",
          "inactivity_warning.inactivity_warning_stage_id",
        )
        .select("inactivity_warning_stage.months_before_deletion")
        .orderBy("inactivity_warning_stage.months_before_deletion")
        .execute(),
    ).toEqual([{ months_before_deletion: 3 }, { months_before_deletion: 6 }]);
    expect(
      await database
        .selectFrom("file")
        .innerJoin("branch", "branch.id", "file.branch_id")
        .innerJoin("file_area", "file_area.id", "file.file_area_id")
        .innerJoin("file_thing", "file_thing.id", "file.file_thing_id")
        .innerJoin("file_type", "file_type.id", "file.file_type_id")
        .select([
          "branch.identifier as branch",
          "file_area.identifier as area",
          "file_thing.identifier as thing",
          "file_type.identifier as type",
          "file_type.content_type",
          "file_type.extension",
          "file.byte_size",
        ])
        .orderBy("file.byte_size")
        .execute(),
    ).toEqual([
      {
        branch: "development",
        area: "account",
        thing: "avatar",
        type: "png",
        content_type: "image/png",
        extension: "png",
        byte_size: 10,
      },
      {
        branch: "feature.development",
        area: "account",
        thing: "avatar",
        type: "file-pdf",
        content_type: "application/pdf",
        extension: "pdf",
        byte_size: 20,
      },
    ]);
  } finally {
    await old.close();
  }
});

test("0004 carries a database made by 0003 over: Notifications become the bell's Communications, settings go per type and Contact", async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 3), { table: ACCOUNT_MIGRATION_TABLE });
    const run = (query: ReturnType<typeof sql>) => query.execute(old.database);
    const rows = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(old.database)).rows;
    const accountId = await old.database.transaction().execute(async (transaction) => {
      const created = (
        await sql<{ id: string }>`insert into account (name) values ('Ana') returning id`.execute(transaction)
      ).rows[0]!;
      await sql`with identifier_row as (insert into identifier (value) values ('ana') returning id)
        insert into account_identifier (account_id, identifier_id) select ${created.id}, id from identifier_row`.execute(
        transaction,
      );
      await sql`with contact_row as (insert into contact default values returning id),
        email_row as (insert into email (contact_id, address) select id, 'ana@example.com' from contact_row),
        link as (insert into account_contact (account_id, contact_id) select ${created.id}, id from contact_row returning id),
        method as (insert into authentication_method (account_id) values (${created.id}) returning id)
        insert into contact_authentication_method (authentication_method_id, account_contact_id)
        select method.id, link.id from method, link`.execute(transaction);
      await sql`with contact_row as (insert into contact default values returning id),
        email_row as (insert into email (contact_id, address) select id, 'ana@work.example' from contact_row)
        insert into account_contact (account_id, contact_id) select ${created.id}, id from contact_row`.execute(
        transaction,
      );
      return created.id;
    });
    // Two Applications: the first one made (the hosting one) has Ana in its Index group, the other an Access of hers.
    const [first] = await rows<{ id: string }>(sql`insert into application (identifier, owner_account_id)
      values ('first', ${accountId}) returning id`);
    const [other] = await rows<{ id: string }>(sql`insert into application (identifier, owner_account_id)
      values ('other', ${accountId}) returning id`);
    await run(sql`with grouped as (insert into authorization_group (application_id, identifier)
        values (${first!.id}, 'index') returning id)
      insert into account_authorization_group (account_id, authorization_group_id) select ${accountId}, id from grouped`);
    await run(
      sql`insert into access (account_id, application_id, token_hash) values (${accountId}, ${other!.id}, 'h')`,
    );
    // Regional languages: pt-PT becomes pt, merged with a pt already there.
    await run(sql`insert into language (identifier) values ('pt-PT'), ('en-GB')`);
    await run(sql`insert into application_language (application_id, language_id)
      select ${first!.id}, id from language where identifier in ('pt-PT', 'en')`);
    await run(sql`insert into application_language (application_id, language_id)
      select ${other!.id}, id from language where identifier = 'en-GB'`);
    await run(sql`insert into account_language (account_id, language_id)
      select ${accountId}, id from language where identifier = 'pt-PT'`);
    await run(sql`insert into notification_type (identifier) values ('welcome'), ('punishment-issued')`);
    const [entry] = await rows<{ id: string }>(sql`insert into notification (account_id, notification_type_id)
      select ${accountId}, id from notification_type order by identifier returning id`);
    await run(sql`insert into notification_read (notification_id) values (${entry!.id})`);
    await run(sql`insert into communication_disabled (account_id, communication_id)
      select ${accountId}, id from communication where identifier = 'inactivity-warning'`);

    expect(await migrate(old.database, accountMigrations.slice(0, 4), { table: ACCOUNT_MIGRATION_TABLE })).toEqual([
      "0004-communication-type-and-contact",
    ]);
    expect(
      await rows(sql`select communication.identifier, (read.id is not null) as read from application_communication entry
        join communication on communication.id = entry.communication_id
        left join application_communication_read read on read.application_communication_id = entry.id order by 1`),
    ).toEqual([
      { identifier: "punishment-issued", read: true },
      { identifier: "welcome", read: false },
    ]);
    // A Communication turned off is off in the application and for every Contact of the account.
    expect(
      await rows(sql`select communication.identifier from application_communication_disabled disabled
        join communication on communication.id = disabled.communication_id`),
    ).toEqual([{ identifier: "inactivity-warning" }]);
    expect(
      await rows(sql`select email.address from contact_communication_disabled disabled
        join account_contact on account_contact.id = disabled.account_contact_id
        join email on email.contact_id = account_contact.contact_id order by 1`),
    ).toEqual([{ address: "ana@example.com" }, { address: "ana@work.example" }]);
    // Every account has an Application Account in each Application it is in or has an Access to; the bell and its
    // switches belong to the first Application made.
    expect(
      await rows(sql`select application.identifier from application_account
        join application on application.id = application_account.application_id order by 1`),
    ).toEqual([{ identifier: "first" }, { identifier: "other" }]);
    expect(
      await rows(sql`select distinct application.identifier from application_communication entry
        join application on application.id = entry.application_id
        union all select application.identifier from application_communication_disabled disabled
        join application on application.id = disabled.application_id`),
    ).toEqual([{ identifier: "first" }, { identifier: "first" }]);
    // Languages lose their region.
    expect(await rows(sql`select identifier from language order by 1`)).toEqual([
      { identifier: "en" },
      { identifier: "pt" },
    ]);
    expect(
      await rows(sql`select application.identifier as application, language.identifier as language
        from application_language join application on application.id = application_language.application_id
        join language on language.id = application_language.language_id order by 1, 2`),
    ).toEqual([
      { application: "first", language: "en" },
      { application: "first", language: "pt" },
      { application: "other", language: "en" },
    ]);
    expect(
      await rows(
        sql`select language.identifier from account_language join language on language.id = account_language.language_id`,
      ),
    ).toEqual([{ identifier: "pt" }]);
    // The new kind (welcome) goes on every type.
    expect(
      await rows(sql`select count(*)::int as count from communication_communication_type pair
        join communication on communication.id = pair.communication_id where communication.identifier = 'welcome'`),
    ).toEqual([{ count: 2 }]);
  } finally {
    await old.close();
  }
});

test("0005 moves everything into the index schema, its functions pinned to it, and public goes", async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 4), { table: ACCOUNT_MIGRATION_TABLE });
    await old.database.insertInto("identifier").values({ value: "Ana" }).execute();
    expect(await migrateAccount(old.database)).toEqual(["0005-index-schema", "0006-punishment-lifted"]);
    const rows = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(old.database)).rows;
    expect(await rows(sql`select nspname from pg_namespace where nspname in ('public', 'index')`)).toEqual([
      { nspname: "index" },
    ]);
    expect(await rows(sql`select current_setting('search_path') as path`)).toEqual([{ path: "index" }]);
    // The migration tables, the protection's too, and the rows, all in index.
    expect(
      await rows(sql`select table_name as name from information_schema.tables
        where table_name in ('account_migration', 'protection_migration', 'identifier') and table_schema = 'index' order by 1`),
    ).toEqual([{ name: "account_migration" }, { name: "identifier" }, { name: "protection_migration" }]);
    expect(await old.database.selectFrom("identifier").select("value").execute()).toEqual([{ value: "Ana" }]);
    // Every function that pinned a search path now pins index, and still works (identifiers unique without regard to case).
    expect(
      await rows(sql`select count(*)::int as count from pg_proc where pronamespace = 'index'::regnamespace
        and array_to_string(proconfig, ',') like '%search_path%' and array_to_string(proconfig, ',') <> 'search_path=index'`),
    ).toEqual([{ count: 0 }]);
    expect(await failure(() => old.database.insertInto("identifier").values({ value: "ANA" }).execute())).toMatch(
      /identifier/,
    );
    // Migrating again changes nothing, and a fresh database ends the same.
    expect(await migrateAccount(old.database)).toEqual([]);
    expect(await migrateProtection(old.database)).toEqual([]);
  } finally {
    await old.close();
  }
});

test("0006 adds punishment-lifted on both types, also where a sending added it already", async () => {
  for (const sentBefore of [false, true]) {
    const old = await createMemoryDatabase<AccountServerDatabase>();
    try {
      await migrateProtection(old.database);
      await migrate(old.database, accountMigrations.slice(0, 5), { table: ACCOUNT_MIGRATION_TABLE });
      if (sentBefore)
        await old.database.insertInto("communication").values({ identifier: "punishment-lifted" }).execute();
      expect(await migrateAccount(old.database)).toEqual(["0006-punishment-lifted"]);
      expect(
        await old.database
          .selectFrom("communication_communication_type")
          .innerJoin("communication", "communication.id", "communication_communication_type.communication_id")
          .innerJoin(
            "communication_type",
            "communication_type.id",
            "communication_communication_type.communication_type_id",
          )
          .select("communication_type.identifier as type")
          .where("communication.identifier", "=", "punishment-lifted")
          .orderBy("communication_type.identifier")
          .execute(),
      ).toEqual([{ type: "application" }, { type: "contact" }]);
    } finally {
      await old.close();
    }
  }
});
