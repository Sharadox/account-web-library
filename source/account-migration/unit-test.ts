import { encryptAccountName } from "@sharadox/account-web-library/account-name-field";
import { encryptEmailAddress } from "@sharadox/account-web-library/email-address-field";
import { encryptIdentifierValue } from "@sharadox/account-web-library/identifier-value-field";
import { createPlainTestAccount } from "@sharadox/account-web-library/test-plain-database";
import type { PlainAccountServerDatabase } from "@sharadox/account-web-library/test-plain-database/type";
import { readTestEmails, readTestIdentifiers } from "@sharadox/account-web-library/test-stored-value";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { sql, type Kysely } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import { migrate } from "@sharadox/database-web-library/migration";
import { migrateProtection } from "@sharadox/protection-web-library/protection-migrate";
import {
  ACCOUNT_MIGRATION_TABLE,
  accountMigrations,
  migrateAccount,
} from "@sharadox/account-web-library/account-migration";
import { asActor, readActor } from "@sharadox/account-web-library/actor";
import { createAccess } from "@sharadox/account-web-library/access-create";
import {
  createTestAction,
  createTestApplication,
  joinTestApplication,
} from "@sharadox/account-web-library/test-application";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { migrateAccountSystem } from "@sharadox/account-web-library/account-system-migrate";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createHash } from "node:crypto";
import { auditMigration } from "@sharadox/database-web-library/audit-migration";
import { typeCountMigration } from "@sharadox/database-web-library/type-count-migration";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

/** A database before 0020 seen with its plain columns (Names, Identifiers, Emails, statements). */
const plainly = (database: Kysely<AccountServerDatabase>) => database as unknown as Kysely<PlainAccountServerDatabase>;

/**
 * Every migration before 0020, the way the carry tests of 0005 to 0015 bring an old database up (they check what those
 * migrations leave, plain columns included; 0020 is tested on its own, in account-system-migrate).
 */
const migrateBeforeFieldEncryption = (database: Kysely<AccountServerDatabase>) =>
  migrate(
    database,
    accountMigrations.filter(({ name }) => name < "0020"),
    { table: ACCOUNT_MIGRATION_TABLE },
  );

/** A database as an earlier migration left it: its tables as they were then, untyped. */
type EarlierDatabase = Record<string, Record<string, unknown>>;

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

/** A contact with its email (its one type), outside any account, in one transaction. */
const contact = async (database: Kysely<AccountServerDatabase>, address: string): Promise<string> => {
  if (!database.isTransaction) return database.transaction().execute((transaction) => contact(transaction, address));
  const { id } = await database.insertInto("contact").defaultValues().returning("id").executeTakeFirstOrThrow();
  await database
    .insertInto("email")
    .values({ contact_id: id, ...(await encryptEmailAddress(keyring, address)) })
    .execute();
  return id;
};

/** A whole account (identifier, an email as a contact method), in one transaction. */
const account = (value: string) =>
  memory.database.transaction().execute(async (transaction) => {
    const { id } = await transaction
      .insertInto("account")
      .values({ name_ciphertext: await encryptAccountName(keyring, "A Person") })
      .returning("id")
      .executeTakeFirstOrThrow();
    const identifier = await transaction
      .insertInto("identifier")
      .values(await encryptIdentifierValue(keyring, value))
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
  expect(await migrateAccount(memory.database, { keyring })).toEqual([]);
  expect(accountMigrations.map(({ name }) => name)).toEqual([
    "0001-account-model",
    "0002-punishment-and-identifier",
    "0003-language-and-kind",
    "0004-communication-type-and-contact",
    "0005-index-schema",
    "0006-punishment-lifted",
    "0007-role-and-way",
    "0008-audit-everywhere",
    "0009-granular-punishment-actions",
    "0010-audit-column-rename",
    "0011-ban-exception-add",
    "0012-access-kind",
    "0013-type-table",
    "0014-access-type-authentication",
    "0015-language-record",
    "0016-account-schema",
    "0017-sub-application",
    "0018-role-identifier-global",
    "0019-passkey-and-account-key",
    "0020-field-encryption",
    "0021-declared-communication",
    "0022-application-closed",
  ]);
  const tables = await sql<{
    name: string;
  }>`select table_name as name from information_schema.tables where table_schema = 'account' order by 1`.execute(
    memory.database,
  );
  expect(tables.rows.map(({ name }) => name)).toEqual([
    "access",
    "access_action_create",
    "access_action_delete",
    "access_action_read",
    "access_action_write",
    "access_application",
    "access_artificial_intelligence",
    "access_authentication",
    "access_device_share",
    "access_expiry",
    "access_human",
    "access_key",
    "access_no_action",
    "account",
    "account_activity",
    "account_avatar",
    "account_contact",
    "account_identifier",
    "account_key",
    "account_key_passkey_wrap",
    "account_key_recovery_wrap",
    "account_language",
    "account_migration",
    "account_role",
    "action",
    "action_create",
    "action_delete",
    "action_read",
    "action_write",
    "application",
    "application_account",
    "application_address",
    "application_closed",
    "application_communication",
    "application_communication_disabled",
    "application_communication_read",
    "application_language",
    "application_secret",
    "authentication_code",
    "authentication_method",
    "authentication_required_action_create",
    "authentication_required_action_delete",
    "authentication_required_action_read",
    "authentication_required_action_write",
    "authenticator_application",
    "authorization_code",
    "branch",
    "communication",
    "communication_application",
    "communication_contact",
    "contact",
    "contact_authentication_method",
    "contact_communication_disabled",
    "declared_communication",
    "device_authentication_method",
    "email",
    "file",
    "file_account_avatar",
    "file_avif",
    "file_gif",
    "file_jpeg",
    "file_png",
    "file_svg",
    "file_webp",
    "identifier",
    "inactivity_warning_one_month",
    "inactivity_warning_six_months",
    "inactivity_warning_three_months",
    "issued_punishment",
    "issued_punishment_contact",
    "issued_punishment_end",
    "issued_punishment_identifier",
    "language",
    "passkey",
    "passkey_challenge",
    "passkey_challenge_account",
    "passkey_prf",
    "passkey_transport_ble",
    "passkey_transport_cable",
    "passkey_transport_hybrid",
    "passkey_transport_internal",
    "passkey_transport_nfc",
    "passkey_transport_smart_card",
    "passkey_transport_usb",
    "protection_migration",
    "punishment",
    "punishment_review",
    "punishment_review_decision",
    "punishment_review_decision_upheld",
    "punishment_role",
    "rate_limit_bucket",
    "required_authentication_method",
    "required_communication",
    "role",
    "role_action_create",
    "role_action_create_permission",
    "role_action_create_prohibition",
    "role_action_delete",
    "role_action_delete_permission",
    "role_action_delete_prohibition",
    "role_action_read",
    "role_action_read_permission",
    "role_action_read_prohibition",
    "role_action_write",
    "role_action_write_permission",
    "role_action_write_prohibition",
    "role_entry",
    "role_index",
    "rule",
    "rule_punishment",
    "rule_punishment_duration",
    "spending_cap_usage",
    "sub_application",
    "used_challenge",
  ]);
  // One table per type value: no table of type identifiers, no type id column. The tables with identifiers hold
  // records (what accounts define), Communications (definitions) and branches (any git branch's name).
  const withIdentifier = await sql<{ name: string }>`select table_name as name from information_schema.columns
    where table_schema = 'account' and column_name = 'identifier' order by 1`.execute(memory.database);
  expect(withIdentifier.rows.map(({ name }) => name)).toEqual([
    "action",
    "application",
    "branch",
    "communication",
    "language",
    "punishment",
    "role",
    "rule",
  ]);
  const typeColumns = await sql<{ name: string }>`select table_name || '.' || column_name as name
    from information_schema.columns where table_schema = 'account'
      and column_name ~ '(type|kind|stage|outcome|language|area|thing)(_id)?$' order by 1`.execute(memory.database);
  // Languages are records (rows anyone may use without a migration), linked by id like Roles.
  expect(typeColumns.rows).toEqual([
    { name: "account_language.language_id" },
    { name: "application_language.language_id" },
  ]);
  expect(await memory.database.selectFrom("language").select("identifier").orderBy("identifier").execute()).toEqual([
    { identifier: "en" },
    { identifier: "pt" },
  ]);
  expect(
    await memory.database.selectFrom("communication").select("identifier").orderBy("identifier").execute(),
  ).toEqual(
    [
      "authentication-code",
      "contact-added",
      "inactivity-warning",
      "punishment-issued",
      "punishment-lifted",
      "punishment-review-decided",
    ].map((identifier) => ({ identifier })),
  );
  // Every Communication goes on every type, but Authentication Codes only to Contacts.
  const on = async (table: "communication_application" | "communication_contact") =>
    (
      await memory.database
        .selectFrom(table)
        .innerJoin(
          "communication",
          "communication.id",
          `${table}.communication_id` as "communication_application.communication_id",
        )
        .select("communication.identifier")
        .orderBy("communication.identifier")
        .execute()
    ).map(({ identifier }) => identifier);
  expect(await on("communication_application")).toEqual([
    "contact-added",
    "inactivity-warning",
    "punishment-issued",
    "punishment-lifted",
    "punishment-review-decided",
  ]);
  expect(await on("communication_contact")).toEqual([
    "authentication-code",
    "contact-added",
    "inactivity-warning",
    "punishment-issued",
    "punishment-lifted",
    "punishment-review-decided",
  ]);
  // No name keeps the old word (tables, columns, constraints, indexes, functions), and none is cut at 63 characters.
  const long = await sql<{ name: string }>`select conname as name from pg_constraint
    where connamespace = 'account'::regnamespace and conname like '%communication%'
      and conname not like '%_not_null' and length(conname) >= 63`.execute(memory.database);
  expect(long.rows).toEqual([]);
  const old = await sql<{ name: string }>`select name from (
      select table_name as name from information_schema.tables where table_schema = 'account'
      union all select column_name from information_schema.columns where table_schema = 'account'
      union all select conname from pg_constraint where connamespace = 'account'::regnamespace
      union all select indexname from pg_indexes where schemaname = 'account'
      union all select proname from pg_proc where pronamespace = 'account'::regnamespace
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
  // No column is null for a fact: only the audit columns naming who, null when nobody (a system job) or gone.
  const nullable = await sql<{ name: string }>`select distinct column_name as name from information_schema.columns
    where table_schema = 'account' and is_nullable = 'YES' order by 1`.execute(memory.database);
  expect(nullable.rows).toEqual([{ name: "created_by" }, { name: "last_updated_at" }, { name: "last_updated_by" }]);
});

test("migrating refuses without the field keyring, before touching anything", async () => {
  const fresh = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await expect(migrateAccount(fresh.database, {} as { keyring: typeof keyring })).rejects.toThrow(
      "migrateAccount needs the field keyring (readFieldKeyring(): FIELD_ENCRYPTION_KEYS and FIELD_INDEX_KEY)",
    );
    const { rows } = await sql<{
      found: string | null;
    }>`select to_regclass('account_migration')::text as found`.execute(fresh.database);
    expect(rows).toEqual([{ found: null }]);
  } finally {
    await fresh.close();
  }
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
  expect(
    await failure(async () =>
      memory.database
        .insertInto("account")
        .values({ name_ciphertext: await encryptAccountName(keyring, "Alone") })
        .execute(),
    ),
  ).toMatch(/an account needs an identifier/);
  expect(
    await failure(() =>
      memory.database.transaction().execute(async (transaction) => {
        const { id } = await transaction
          .insertInto("account")
          .values({ name_ciphertext: await encryptAccountName(keyring, "No Contact") })
          .returning("id")
          .executeTakeFirstOrThrow();
        const identifier = await transaction
          .insertInto("identifier")
          .values(await encryptIdentifierValue(keyring, "nobody"))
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
    await failure(async () =>
      memory.database
        .insertInto("identifier")
        .values(await encryptIdentifierValue(keyring, "second"))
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
  expect(await readTestIdentifiers(memory.database)).toEqual(["ana", "second"]);
  expect(await readTestEmails(memory.database)).toEqual(["ana@example.com"]);
  expect(await memory.database.selectFrom("authentication_method").selectAll().execute()).toEqual([]);
});

test("identifiers and emails are unique without regard to case, by their blind indexes; the code keeps their shapes", async () => {
  await account("Ana");
  expect(
    await failure(async () =>
      memory.database
        .insertInto("identifier")
        .values(await encryptIdentifierValue(keyring, "ANA"))
        .execute(),
    ),
  ).toBe("identifier_value_index_unique");
  expect(await failure(() => contact(memory.database, "ana@example.com"))).toBe("email_address_index_unique");
  // Since 0020 the shapes are the writing code's rules (the database sees only ciphertext).
  expect(await failure(() => encryptIdentifierValue(keyring, "a--b"))).toMatch(/account\.identifier\.value: /);
  expect(await failure(() => contact(memory.database, "Big@Example.com"))).toMatch(/account\.email\.address: /);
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

/** The id of a Communication's or a branch's row, by its identifier. */
const kind = (table: "communication" | "branch", identifier: string) =>
  memory.database
    .selectFrom(table)
    .select("id")
    .where("identifier", "=", identifier)
    .executeTakeFirstOrThrow()
    .then(({ id }) => id);

/** An Access of the account in the Application, human, in one transaction (its type row with it). */
const humanAccess = (accountId: string, applicationId: string, token_hash: string = crypto.randomUUID()) =>
  memory.database.transaction().execute(async (transaction) => {
    const access = await transaction
      .insertInto("access")
      .values({ account_id: accountId, application_id: applicationId, token_hash })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto("access_human").values({ access_id: access.id }).execute();
    return access;
  });

/** An application owned by an account, with a Rule carrying a Ban of the given length. */
const application = async (ownerAccountId: string, identifier = "shop") => {
  const { id } = await memory.database
    .insertInto("application")
    .values({ identifier, owner_account_id: ownerAccountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  return id;
};
test("an issued Punishment keeps its Identifier and Contacts, is of its Rule's Application, and has at most two reviews", async () => {
  const ana = await account("ana");
  const applicationId = await application(ana.accountId);
  const other = await application(ana.accountId, "blog");
  const insert = <Table extends "rule" | "punishment" | "role">(table: Table, onto = applicationId) =>
    memory.database
      .insertInto(table as "rule")
      .values({ application_id: onto, identifier: "spam" })
      .returning("id")
      .executeTakeFirstOrThrow();
  const rule = await insert("rule");
  const ban = await insert("punishment");
  const elsewhere = await insert("punishment", other);
  const role = await insert("role");
  await memory.database.insertInto("punishment_role").values({ punishment_id: ban.id, role_id: role.id }).execute();
  expect(
    await failure(() =>
      memory.database.insertInto("punishment_role").values({ punishment_id: ban.id, role_id: role.id }).execute(),
    ),
  ).toBe("punishment_role_key");
  expect(
    await failure(() =>
      memory.database.insertInto("rule_punishment").values({ rule_id: rule.id, punishment_id: elsewhere.id }).execute(),
    ),
  ).toMatch(/its own application's rule/);
  const link = await memory.database
    .insertInto("rule_punishment")
    .values({ rule_id: rule.id, punishment_id: ban.id })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(
    await failure(() =>
      memory.database.insertInto("rule_punishment").values({ rule_id: rule.id, punishment_id: ban.id }).execute(),
    ),
  ).toBe("rule_punishment_key");
  expect(
    await failure(() =>
      memory.database
        .insertInto("rule_punishment_duration")
        .values({ rule_punishment_id: link.id, seconds: 0 })
        .execute(),
    ),
  ).toBe("rule_punishment_duration_seconds_check");
  expect(
    await failure(() =>
      memory.database
        .insertInto("issued_punishment")
        .values({ rule_id: rule.id, punishment_id: elsewhere.id })
        .execute(),
    ),
  ).toMatch(/its own application's rule/);
  const issued = await memory.database
    .insertInto("issued_punishment")
    .values({ rule_id: rule.id, punishment_id: ban.id })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database
    .insertInto("issued_punishment_identifier")
    .values({ issued_punishment_id: issued.id, identifier_id: ana.identifierId })
    .execute();
  await memory.database
    .insertInto("issued_punishment_contact")
    .values({ issued_punishment_id: issued.id, contact_id: ana.contactId })
    .execute();
  expect(await failure(() => memory.database.deleteFrom("identifier").execute())).toBe(
    "issued_punishment_identifier_identifier_id_fkey",
  );
  expect(await failure(() => memory.database.deleteFrom("contact").execute())).toBe(
    "issued_punishment_contact_contact_id_fkey",
  );
  await memory.database
    .insertInto("punishment_review")
    .values({ issued_punishment_id: issued.id, statement_ciphertext: "sealed-one" })
    .execute();
  const second = await memory.database
    .insertInto("punishment_review")
    .values({ issued_punishment_id: issued.id, statement_ciphertext: "sealed-two" })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(
    await failure(() =>
      memory.database
        .insertInto("punishment_review")
        .values({ issued_punishment_id: issued.id, statement_ciphertext: "sealed-three" })
        .execute(),
    ),
  ).toMatch(/at most two reviews/);
  // A decision has exactly one outcome (upheld), checked at commit.
  expect(
    await failure(() =>
      memory.database.insertInto("punishment_review_decision").values({ punishment_review_id: second.id }).execute(),
    ),
  ).toMatch(/punishment_review_decision has 0 type rows/);
  await memory.database.transaction().execute(async (transaction) => {
    const decision = await transaction
      .insertInto("punishment_review_decision")
      .values({ punishment_review_id: second.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("punishment_review_decision_upheld")
      .values({ punishment_review_decision_id: decision.id })
      .execute();
  });
  // A Rule no longer carrying the Punishment keeps those issued; the Punishment deleted takes them with it.
  await memory.database.deleteFrom("rule_punishment").execute();
  expect(await memory.database.selectFrom("issued_punishment").select("id").execute()).toEqual([{ id: issued.id }]);
  await memory.database.deleteFrom("punishment").where("id", "=", ban.id).execute();
  expect(await memory.database.selectFrom("issued_punishment").select("id").execute()).toEqual([]);
  expect(await memory.database.selectFrom("punishment_review").select("id").execute()).toEqual([]);
  expect(await memory.database.selectFrom("punishment_role").select("id").execute()).toEqual([]);
});

test("identifiers are unique without regard to case in their scope; system ones are kebab-case", async () => {
  const ana = await account("ana");
  const shop = await application(ana.accountId, "Shop");
  expect(await failure(() => application(ana.accountId, "SHOP"))).toBe("application_identifier_key");
  expect(await failure(() => application(ana.accountId, " shop"))).toBe("application_identifier_check");
  expect(await failure(() => application(ana.accountId, ""))).toBe("application_identifier_check");
  expect(await failure(() => application(ana.accountId, "a\tb"))).toBe("application_identifier_check");
  const blog = await application(ana.accountId, "Blog Posts");
  for (const table of ["role", "rule", "punishment"] as const) {
    await memory.database.insertInto(table).values({ application_id: shop, identifier: "Write Posts" }).execute();
    // A Rule's or a Punishment's identifier is unique in its Application; a Role's in all of them (0018).
    const elsewhere = failure(() =>
      memory.database.insertInto(table).values({ application_id: blog, identifier: "write posts" }).execute(),
    );
    expect(await elsewhere).toBe(table === "role" ? "role_identifier_key" : "none");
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
  // An Action, done in at least one way.
  await createTestAction(memory.database, { applicationId: shop, identifier: "Order" });
  expect(await failure(() => createTestAction(memory.database, { applicationId: shop, identifier: "ORDER" }))).toBe(
    "action_identifier_key",
  );
});

test("Communications and branches are rows of identifiers unique without regard to case; types are tables", async () => {
  await memory.database.insertInto("communication").values({ identifier: "some-communication" }).execute();
  expect(
    await failure(() =>
      memory.database.insertInto("communication").values({ identifier: "some-communication" }).execute(),
    ),
  ).toBe("communication_identifier_key");
  expect(
    await failure(() =>
      memory.database.insertInto("communication").values({ identifier: "Some Communication" }).execute(),
    ),
  ).toBe("communication_identifier_check");
  await memory.database.insertInto("branch").values({ identifier: "feature.development" }).execute();
  for (const identifier of ["Index", "a..b", "x".repeat(101)])
    expect(await failure(() => memory.database.insertInto("branch").values({ identifier }).execute())).toBe(
      "branch_identifier_check",
    );
  // Each type table names its thing once, gone with it.
  const ana = await account("ana");
  await memory.database.insertInto("inactivity_warning_six_months").values({ account_id: ana.accountId }).execute();
  expect(
    await failure(() =>
      memory.database.insertInto("inactivity_warning_six_months").values({ account_id: ana.accountId }).execute(),
    ),
  ).toBe("inactivity_warning_six_months_account_id_key");
  // An Authentication Method is a Contact's or a device's, exactly one.
  const device = await memory.database.transaction().execute(async (transaction) => {
    const method = await transaction
      .insertInto("authentication_method")
      .values({ account_id: ana.accountId })
      .returning("id")
      .executeTakeFirstOrThrow();
    // A Device is itself exactly one of its types (0019): here an Authenticator Application.
    const part = await transaction
      .insertInto("device_authentication_method")
      .values({ authentication_method_id: method.id })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto("authenticator_application")
      .values({ device_authentication_method_id: part.id, secret_ciphertext: "v1.x.y" })
      .execute();
    return method.id;
  });
  const otherContact = await contact(memory.database, "ana.other@example.com");
  const otherLink = await memory.database
    .insertInto("account_contact")
    .values({ account_id: ana.accountId, contact_id: otherContact })
    .returning("id")
    .executeTakeFirstOrThrow();
  expect(
    await failure(() =>
      memory.database
        .insertInto("contact_authentication_method")
        .values({ authentication_method_id: device, account_contact_id: otherLink.id })
        .execute(),
    ),
  ).toMatch(/authentication_method has 2 type rows \(exactly-one\)/);
  expect(
    await failure(() =>
      memory.database.insertInto("authentication_method").values({ account_id: ana.accountId }).execute(),
    ),
  ).toMatch(/authentication_method has 0 type rows \(exactly-one\)/);
  // A Communication goes on at least one type.
  const added = await kind("communication", "contact-added");
  await memory.database.deleteFrom("communication_application").where("communication_id", "=", added).execute();
  expect(
    await failure(() =>
      memory.database.deleteFrom("communication_contact").where("communication_id", "=", added).execute(),
    ),
  ).toMatch(/communication has 0 type rows \(at-least-one\)/);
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
  for (const table of ["communication_application", "communication_contact"] as const)
    expect(
      await memory.database.selectFrom(table).select("id").where("communication_id", "=", welcome.id).execute(),
    ).toHaveLength(1);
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
  expect(await memory.database.selectFrom("communication_application").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("communication_contact").selectAll().execute()).toEqual([]);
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
  // Using an Application makes it: a Role given, an Access, a code of Sign In with…; once.
  const role = await memory.database
    .insertInto("role")
    .values({ application_id: shop, identifier: "index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await memory.database.insertInto("account_role").values({ account_id: bea.accountId, role_id: role.id }).execute();
  await humanAccess(bea.accountId, shop, "one");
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
  // Deleting the shop one takes its Roles, Access, bell and switch; the blog's stay, and so does the account.
  await memory.database
    .deleteFrom("application_account")
    .where("account_id", "=", bea.accountId)
    .where("application_id", "=", shop)
    .execute();
  expect(await accounts()).toEqual([{ account_id: bea.accountId, application_id: blog }]);
  expect(await memory.database.selectFrom("account_role").select("id").execute()).toEqual([]);
  expect(await memory.database.selectFrom("access").select("id").execute()).toEqual([]);
  expect(await memory.database.selectFrom("application_communication").select("id").execute()).toEqual([]);
  expect(
    await memory.database.selectFrom("application_communication_disabled").select("application_id").execute(),
  ).toEqual([{ application_id: blog }]);
  expect(await memory.database.selectFrom("authorization_code").select("application_id").execute()).toEqual([
    { application_id: blog },
  ]);
  // Deleting the account or the Application takes it too.
  await memory.database.deleteFrom("application").where("id", "=", blog).execute();
  expect(await accounts()).toEqual([]);
  await humanAccess(bea.accountId, shop, "two");
  await memory.database.deleteFrom("account").where("id", "=", bea.accountId).execute();
  expect(await accounts()).toEqual([]);
});

test("a required method, a way needing authentication and an account's language are rows of their own tables", async () => {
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
  await createTestAction(memory.database, {
    applicationId: shop,
    identifier: "order",
    ways: ["read", "delete"],
    requiring: ["delete"],
  });
  // Languages are rows of the language table: an Application speaks some (each once), and an account has exactly
  // one, English from its creation until it chooses another, switchable inside a transaction.
  const language = async (identifier: string) =>
    (
      await memory.database
        .selectFrom("language")
        .select("id")
        .where("identifier", "=", identifier)
        .executeTakeFirstOrThrow()
    ).id;
  const english = await language("en");
  const portuguese = await language("pt");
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
  expect(await memory.database.selectFrom("account_language").select(["account_id", "language_id"]).execute()).toEqual([
    { account_id: ana.accountId, language_id: english },
  ]);
  expect(
    await failure(() =>
      memory.database
        .insertInto("account_language")
        .values({ account_id: ana.accountId, language_id: portuguese })
        .execute(),
    ),
  ).toBe("account_language_account_id_key");
  expect(
    await failure(() =>
      memory.database.deleteFrom("account_language").where("account_id", "=", ana.accountId).execute(),
    ),
  ).toMatch(/account has 0 type rows \(exactly-one\)/);
  await memory.database.transaction().execute(async (transaction) => {
    await transaction.deleteFrom("account_language").where("account_id", "=", ana.accountId).execute();
    await transaction
      .insertInto("account_language")
      .values({ account_id: ana.accountId, language_id: portuguese })
      .execute();
  });
  // Identifiers are BCP 47 in lowercase, unique without regard to case; a new language is one more row.
  for (const identifier of ["PT", "english", "pt_PT", ""])
    expect(await failure(() => memory.database.insertInto("language").values({ identifier }).execute())).toBe(
      "language_identifier_check",
    );
  const french = (
    await memory.database.insertInto("language").values({ identifier: "fr" }).returning("id").executeTakeFirstOrThrow()
  ).id;
  await memory.database.insertInto("language").values({ identifier: "pt-br" }).execute();
  await memory.database.updateTable("account_language").set({ language_id: french }).execute();
  // A language an account has can't go (it would leave the account without one); one nobody has can.
  expect(await failure(() => memory.database.deleteFrom("language").where("id", "=", french).execute())).toMatch(
    /account has 0 type rows \(exactly-one\)/,
  );
  await memory.database.updateTable("account_language").set({ language_id: english }).execute();
  await memory.database.deleteFrom("language").where("id", "=", french).execute();
  // English, the default, stays.
  expect(await failure(() => memory.database.deleteFrom("language").where("id", "=", english).execute())).toMatch(
    /english stays/,
  );
  expect(
    await failure(() =>
      memory.database.updateTable("language").set({ identifier: "eng" }).where("id", "=", english).execute(),
    ),
  ).toMatch(/english stays/);
  await memory.database.updateTable("language").set({ identifier: "pt" }).where("id", "=", portuguese).execute();
  expect(await memory.database.selectFrom("authentication_required_action_delete").select("id").execute()).toHaveLength(
    1,
  );
  await memory.database.deleteFrom("action").execute();
  expect(await memory.database.selectFrom("authentication_required_action_delete").select("id").execute()).toEqual([]);
  await memory.database.deleteFrom("account").execute();
  expect(await memory.database.selectFrom("required_authentication_method").selectAll().execute()).toEqual([]);
  // The account (and the Application it owned) gone take their languages with them; the languages stay.
  for (const table of ["account_language", "application_language"] as const)
    expect(await memory.database.selectFrom(table).selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("language").select("identifier").orderBy("identifier").execute()).toEqual([
    { identifier: "en" },
    { identifier: "pt" },
    { identifier: "pt-br" },
  ]);
});

test("Roles and Accesses stay within one Application; every Access belongs to one; an Action keeps a way", async () => {
  const ana = await account("ana");
  const shop = await application(ana.accountId, "shop");
  const blog = await application(ana.accountId, "blog");
  const role = await memory.database
    .insertInto("role")
    .values({ application_id: shop, identifier: "index" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const wayOf = async (applicationId: string, identifier: string) => {
    const actionId = await createTestAction(memory.database, { applicationId, identifier, ways: ["read"] });
    return (
      await memory.database
        .selectFrom("action_read")
        .select("id")
        .where("action_id", "=", actionId)
        .executeTakeFirstOrThrow()
    ).id;
  };
  const post = await wayOf(blog, "post");
  const order = await wayOf(shop, "order");
  expect(
    await failure(() =>
      memory.database.insertInto("role_action_read").values({ role_id: role.id, action_read_id: post }).execute(),
    ),
  ).toMatch(/its own application/);
  // A link is exactly one of a Permission and a Prohibition, checked at commit.
  const link = (types: ("permission" | "prohibition")[]) =>
    memory.database.transaction().execute(async (transaction) => {
      const { id } = await transaction
        .insertInto("role_action_read")
        .values({ role_id: role.id, action_read_id: order })
        .returning("id")
        .executeTakeFirstOrThrow();
      for (const type of types)
        await transaction.insertInto(`role_action_read_${type}`).values({ role_action_read_id: id }).execute();
    });
  for (const types of [[], ["permission", "prohibition"]] as const)
    expect(await failure(() => link([...types]))).toMatch(/either a permission or a prohibition/);
  await link(["prohibition"]);
  expect(await failure(() => memory.database.deleteFrom("role_action_read_prohibition").execute())).toMatch(
    /either a permission or a prohibition/,
  );
  expect(
    await failure(() =>
      sql`insert into access (account_id, token_hash) values (${ana.accountId}, 'x')`.execute(memory.database),
    ),
  ).toMatch(/23502/);
  const access = await humanAccess(ana.accountId, shop, "hash");
  expect(
    await failure(() =>
      memory.database.insertInto("access_action_read").values({ access_id: access.id, action_read_id: post }).execute(),
    ),
  ).toMatch(/its own application/);
  // An Action without a way, or losing its last one, is refused at commit.
  expect(
    await failure(() =>
      memory.database.insertInto("action").values({ application_id: shop, identifier: "nothing" }).execute(),
    ),
  ).toMatch(/at least one way/);
  expect(await failure(() => memory.database.deleteFrom("action_read").where("id", "=", post).execute())).toMatch(
    /at least one way/,
  );
  await memory.database.deleteFrom("application").where("id", "=", shop).execute();
  expect(await memory.database.selectFrom("access").select("id").execute()).toEqual([]);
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
  for (const table of ["inactivity_warning_six_months", "inactivity_warning_three_months"] as const)
    await memory.database.insertInto(table).values({ account_id: ana.accountId }).execute();
  expect(
    await failure(() =>
      memory.database.insertInto("inactivity_warning_six_months").values({ account_id: ana.accountId }).execute(),
    ),
  ).toBe("inactivity_warning_six_months_account_id_key");
  await memory.database.deleteFrom("account").execute();
  expect(await memory.database.selectFrom("inactivity_warning_six_months").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("inactivity_warning_three_months").selectAll().execute()).toEqual([]);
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
  const file = await memory.database.transaction().execute(async (transaction) => {
    const made = await transaction
      .insertInto("file")
      .values({ application_id: applicationId, branch_id: branchId, byte_size: 10 })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto("file_account_avatar").values({ file_id: made.id }).execute();
    await transaction.insertInto("file_png").values({ file_id: made.id }).execute();
    return made;
  });
  await memory.database.insertInto("account_avatar").values({ account_id: ana.accountId, file_id: file.id }).execute();
  expect(await failure(() => memory.database.deleteFrom("file").execute())).toBe("account_avatar_file_id_fkey");
  expect(await failure(() => memory.database.deleteFrom("application").execute())).toBe("file_application_id_fkey");
  expect(await failure(() => memory.database.deleteFrom("account").execute())).toMatch(
    /account_avatar_account_id_fkey|file_application_id_fkey/,
  );
  // A file's branch stays while it does: its object must go first.
  expect(await failure(() => memory.database.deleteFrom("branch").execute())).toBe("file_branch_id_fkey");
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
    const database = old.database as unknown as Kysely<EarlierDatabase>;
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
    const database = old.database as unknown as Kysely<EarlierDatabase>;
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
    await plainly(old.database).insertInto("identifier").values({ value: "Ana" }).execute();
    // 0005 alone (0016 later moves everything again, into account).
    expect(await migrate(old.database, accountMigrations.slice(0, 5), { table: ACCOUNT_MIGRATION_TABLE })).toEqual([
      "0005-index-schema",
    ]);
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
    expect(await plainly(old.database).selectFrom("identifier").select("value").execute()).toEqual([{ value: "Ana" }]);
    // Every function that pinned a search path now pins index, and still works (identifiers unique without regard to case).
    expect(
      await rows(sql`select count(*)::int as count from pg_proc where pronamespace = 'index'::regnamespace
        and array_to_string(proconfig, ',') like '%search_path%' and array_to_string(proconfig, ',') <> 'search_path=index'`),
    ).toEqual([{ count: 0 }]);
    expect(
      await failure(() => plainly(old.database).insertInto("identifier").values({ value: "ANA" }).execute()),
    ).toMatch(/identifier/);
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([
      "0006-punishment-lifted",
      "0007-role-and-way",
      "0008-audit-everywhere",
      "0009-granular-punishment-actions",
      "0010-audit-column-rename",
      "0011-ban-exception-add",
      "0012-access-kind",
      "0013-type-table",
      "0014-access-type-authentication",
      "0015-language-record",
      "0016-account-schema",
      "0017-sub-application",
      "0018-role-identifier-global",
      "0019-passkey-and-account-key",
    ]);
    // Migrating again changes nothing, and a fresh database ends the same.
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([]);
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
      expect(await migrate(old.database, accountMigrations.slice(0, 6), { table: ACCOUNT_MIGRATION_TABLE })).toEqual([
        "0006-punishment-lifted",
      ]);
      expect(
        await (old.database as unknown as Kysely<EarlierDatabase>)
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

test("0007 carries a database made by 0006 over: Roles, Actions with ways, Punishments giving Roles, no null facts, audit", async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 6), { table: ACCOUNT_MIGRATION_TABLE });
    const run = (query: ReturnType<typeof sql>) => query.execute(old.database);
    const rows = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(old.database)).rows;
    const one = async <Row>(query: ReturnType<typeof sql<Row>>) => (await rows(query))[0]!;
    const person = (name: string) =>
      old.database.transaction().execute(async (transaction) => {
        const created = (
          await sql<{ id: string }>`insert into account (name, created_at) values (${name}, '2026-01-02T03:04:05Z')
            returning id`.execute(transaction)
        ).rows[0]!;
        await sql`with identifier_row as (insert into identifier (value) values (${name}) returning id)
          insert into account_identifier (account_id, identifier_id) select ${created.id}, id from identifier_row`.execute(
          transaction,
        );
        await sql`with contact_row as (insert into contact default values returning id),
          email_row as (insert into email (contact_id, address) select id, ${`${name}@example.com`} from contact_row),
          link as (insert into account_contact (account_id, contact_id) select ${created.id}, id from contact_row returning id),
          method as (insert into authentication_method (account_id) values (${created.id}) returning id)
          insert into contact_authentication_method (authentication_method_id, account_contact_id)
          select method.id, link.id from method, link`.execute(transaction);
        return created.id;
      });
    const ana = await person("ana");
    const bea = await person("bea");
    const { id: hosting } = await one<{ id: string }>(sql`insert into application (identifier, owner_account_id)
      values ('account', ${ana}) returning id`);
    const { id: blog } = await one<{ id: string }>(sql`insert into application (identifier, owner_account_id)
      values ('blog', ${ana}) returning id`);
    const action = async (applicationId: string, identifier: string, required = false) => {
      const { id } = await one<{ id: string }>(
        sql`insert into action (application_id, identifier) values (${applicationId}, ${identifier}) returning id`,
      );
      if (required) await run(sql`insert into authentication_required_action (action_id) values (${id})`);
      return id;
    };
    const accountActions = {
      "account-read": await action(hosting, "account-read"),
      "application-list": await action(hosting, "application-list"),
      "application-detail": await action(hosting, "application-detail", true),
      "identifier-change": await action(hosting, "identifier-change", true),
      "sign-out": await action(hosting, "sign-out"),
      "account-addition": await action(hosting, "account-addition"),
      custom: await action(hosting, "Custom Thing"),
    };
    // In an Application without the account system's Actions, a same name is the owner's own: kept as it is.
    const postWrite = await action(blog, "post-write", true);
    const blogRead = await action(blog, "account-read");
    const group = async (applicationId: string, identifier: string, actionIds: string[]) => {
      const { id } = await one<{ id: string }>(
        sql`insert into authorization_group (application_id, identifier) values (${applicationId}, ${identifier}) returning id`,
      );
      for (const actionId of actionIds)
        await run(
          sql`insert into authorization_group_action (authorization_group_id, action_id) values (${id}, ${actionId})`,
        );
      return id;
    };
    const index = await group(hosting, "index", Object.values(accountActions));
    const staff = await group(blog, "staff", [postWrite, blogRead]);
    await group(blog, "Ban", []);
    await run(sql`insert into account_authorization_group (account_id, authorization_group_id)
      values (${bea}, ${index}), (${ana}, ${staff})`);
    const access = async (
      token: string,
      actionIds: string[],
      expiresAt: string | null,
      authenticatedAt: string | null,
    ) => {
      const { id } = await one<{ id: string }>(sql`insert into access
        (account_id, application_id, token_hash, expires_at, authenticated_at, created_at)
        values (${bea}, ${hosting}, ${token}, ${expiresAt}, ${authenticatedAt}, '2026-02-03T00:00:00Z') returning id`);
      for (const actionId of actionIds)
        await run(sql`insert into access_action (access_id, action_id) values (${id}, ${actionId})`);
      return id;
    };
    const limited = await access(
      "limited",
      [accountActions["application-list"], accountActions["application-detail"], accountActions["identifier-change"]],
      "2030-01-01T00:00:00Z",
      "2026-02-03T00:05:00Z",
    );
    await access("addition-only", [accountActions["account-addition"]], null, null);
    const open = await access("open", [], null, null);
    // Rules carrying Bans, in both Applications; one Ban issued with an end, with its review.
    const { id: ban } = await one<{ id: string }>(sql`select id from punishment_type where identifier = 'ban'`);
    const rule = async (applicationId: string, identifier: string, seconds: number | null) => {
      const { id } = await one<{ id: string }>(
        sql`insert into rule (application_id, identifier) values (${applicationId}, ${identifier}) returning id`,
      );
      await run(sql`insert into rule_punishment (rule_id, punishment_type_id, duration_seconds)
        values (${id}, ${ban}, ${seconds})`);
      return id;
    };
    const spam = await rule(hosting, "spam", 3600);
    await rule(hosting, "rudeness", null);
    await rule(blog, "troll", null);
    const issued = await one<{
      id: string;
    }>(sql`insert into punishment (rule_id, punishment_type_id, created_at, ends_at)
      values (${spam}, ${ban}, '2026-03-01T00:00:00Z', '2026-03-01T01:00:00Z') returning id`);
    const permanent = await one<{ id: string }>(sql`insert into punishment (rule_id, punishment_type_id)
      values (${spam}, ${ban}) returning id`);
    await run(sql`insert into punishment_identifier (punishment_id, identifier_id)
      select ${issued.id}, identifier_id from account_identifier where account_id = ${bea}`);
    await run(sql`insert into punishment_contact (punishment_id, contact_id)
      select ${issued.id}, contact_id from account_contact where account_id = ${bea}`);
    const review = await one<{ id: string }>(sql`insert into punishment_review (punishment_id, statement)
      values (${issued.id}, 'Please') returning id`);
    await run(sql`insert into punishment_review_decision (punishment_review_id, punishment_review_outcome_id, decided_at)
      select ${review.id}, id, '2026-03-01T00:30:00Z' from punishment_review_outcome`);

    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([
      "0007-role-and-way",
      "0008-audit-everywhere",
      "0009-granular-punishment-actions",
      "0010-audit-column-rename",
      "0011-ban-exception-add",
      "0012-access-kind",
      "0013-type-table",
      "0014-access-type-authentication",
      "0015-language-record",
      "0016-account-schema",
      "0017-sub-application",
      "0018-role-identifier-global",
      "0019-passkey-and-account-key",
    ]);

    // Actions: the account system's become nouns with ways, the requirement kept per way; account-addition goes.
    const ways = await rows<{ application: string; identifier: string; way: string; required: boolean }>(sql`
      select application.identifier as application, action.identifier, way.way,
        way.required from action join application on application.id = action.application_id
      join (${sql.join(
        (["create", "read", "write", "delete"] as const).map(
          (way) => sql`select action_id, ${way}::text as way, exists (select 1 from ${sql.table(
            `authentication_required_action_${way}`,
          )} required where required.${sql.ref(`action_${way}_id`)} = way_row.id) as required
          from ${sql.table(`action_${way}`)} way_row`,
        ),
        sql` union all `,
      )}) way on way.action_id = action.id order by 1, 2, 3`);
    expect(ways).toEqual([
      { application: "account", identifier: "Custom Thing", way: "write", required: false },
      { application: "account", identifier: "account", way: "read", required: false },
      { application: "account", identifier: "application", way: "read", required: true },
      { application: "account", identifier: "identifier", way: "write", required: true },
      { application: "account", identifier: "sign-in", way: "delete", required: false },
      { application: "blog", identifier: "account-read", way: "write", required: false },
      { application: "blog", identifier: "post-write", way: "write", required: true },
    ]);
    // Grants become Permissions of the Roles (Authorization Groups were), duplicates merged; memberships stay.
    const links = await rows<{ role: string; action: string; way: string; kind: string }>(sql`
      select role.identifier as role, action.identifier as action, link.way, link.kind from role
      join (${sql.join(
        (["create", "read", "write", "delete"] as const).map(
          (way) => sql`select link_row.role_id, way_row.action_id, ${way}::text as way,
            case when exists (select 1 from ${sql.table(`role_action_${way}_permission`)} kind_row
              where kind_row.${sql.ref(`role_action_${way}_id`)} = link_row.id) then 'permission' else 'prohibition' end as kind
            from ${sql.table(`role_action_${way}`)} link_row
            join ${sql.table(`action_${way}`)} way_row on way_row.id = link_row.${sql.ref(`action_${way}_id`)}`,
        ),
        sql` union all `,
      )}) link on link.role_id = role.id join action on action.id = link.action_id order by 1, 2, 3`);
    expect(links).toEqual([
      { role: "index", action: "Custom Thing", way: "write", kind: "permission" },
      { role: "index", action: "account", way: "read", kind: "permission" },
      { role: "index", action: "application", way: "read", kind: "permission" },
      { role: "index", action: "identifier", way: "write", kind: "permission" },
      { role: "index", action: "sign-in", way: "delete", kind: "permission" },
      { role: "staff", action: "account-read", way: "write", kind: "permission" },
      { role: "staff", action: "post-write", way: "write", kind: "permission" },
    ]);
    expect(
      await rows(sql`select account.name, role.identifier from account_role join account on account.id = account_role.account_id
        join role on role.id = account_role.role_id order by 1`),
    ).toEqual([
      { name: "ana", identifier: "staff" },
      { name: "bea", identifier: "index" },
    ]);
    // Accesses keep what they could do; one limited to a dropped Action only goes; expiry and Authentication are rows.
    expect(
      await rows(sql`select access.token_hash, action.identifier, link.way from access
        join (select access_id, action_id, 'read' as way from access_action_read join action_read on action_read.id = access_action_read.action_read_id
          union all select access_id, action_id, 'write' from access_action_write join action_write on action_write.id = access_action_write.action_write_id) link
        on link.access_id = access.id join action on action.id = link.action_id order by 1, 2`),
    ).toEqual([
      { token_hash: "limited", identifier: "application", way: "read" },
      { token_hash: "limited", identifier: "identifier", way: "write" },
    ]);
    expect(await rows(sql`select token_hash from access order by 1`)).toEqual([
      { token_hash: "limited" },
      { token_hash: "open" },
    ]);
    expect(await rows(sql`select access_id, expires_at from access_expiry`)).toEqual([
      { access_id: limited, expires_at: new Date("2030-01-01T00:00:00Z") },
    ]);
    expect(await rows(sql`select access_id, authenticated_at from access_authentication`)).toEqual([
      { access_id: limited, authenticated_at: new Date("2026-02-03T00:05:00Z") },
    ]);
    expect(open).toBeDefined();
    // Each Punishment type in use is a Punishment of the Application, giving a Role of the same identifier (an
    // existing one is reused); Rules link to it, with their durations.
    expect(
      await rows(sql`select application.identifier as application, punishment.identifier as punishment, role.identifier as role
        from punishment join application on application.id = punishment.application_id
        join punishment_role on punishment_role.punishment_id = punishment.id join role on role.id = punishment_role.role_id
        order by 1`),
    ).toEqual([
      { application: "account", punishment: "ban", role: "ban" },
      // 0018 prefixes the identifier the account system's Application had first.
      { application: "blog", punishment: "ban", role: "blog-Ban" },
    ]);
    expect(
      await rows(sql`select rule.identifier as rule, punishment.identifier as punishment, duration.seconds from rule_punishment
        join rule on rule.id = rule_punishment.rule_id join punishment on punishment.id = rule_punishment.punishment_id
        left join rule_punishment_duration duration on duration.rule_punishment_id = rule_punishment.id order by 1`),
    ).toEqual([
      { rule: "rudeness", punishment: "ban", seconds: null },
      { rule: "spam", punishment: "ban", seconds: 3600 },
      { rule: "troll", punishment: "ban", seconds: null },
    ]);
    // Issued Punishments keep their ids, Identifier, Contacts and reviews; an end is a row of its own.
    expect(
      await rows(sql`select issued.id, punishment.identifier, rule.identifier as rule, issued.created_at, issued_end.ends_at
        from issued_punishment issued join punishment on punishment.id = issued.punishment_id join rule on rule.id = issued.rule_id
        left join issued_punishment_end issued_end on issued_end.issued_punishment_id = issued.id order by issued.id`),
    ).toEqual(
      [
        {
          id: issued.id,
          identifier: "ban",
          rule: "spam",
          created_at: new Date("2026-03-01T00:00:00Z"),
          ends_at: new Date("2026-03-01T01:00:00Z"),
        },
        { id: permanent.id, identifier: "ban", rule: "spam", created_at: expect.any(Date), ends_at: null },
      ].sort((first, second) => first.id.localeCompare(second.id)),
    );
    expect(await rows(sql`select issued_punishment_id from issued_punishment_identifier`)).toEqual([
      { issued_punishment_id: issued.id },
    ]);
    expect(await rows(sql`select issued_punishment_id from issued_punishment_contact`)).toEqual([
      { issued_punishment_id: issued.id },
    ]);
    expect(await rows(sql`select issued_punishment_id, created_at from punishment_review`)).toEqual([
      { issued_punishment_id: issued.id, created_at: expect.any(Date) },
    ]);
    expect(await rows(sql`select created_at from punishment_review_decision`)).toEqual([
      { created_at: new Date("2026-03-01T00:30:00Z") },
    ]);
    // Audit: a row's creation is its old creation time, else its UUIDv7's; nobody known made it.
    expect(
      await rows(sql`select created_at, last_updated_at, created_by, last_updated_by from account where id = ${ana}`),
    ).toEqual([
      {
        created_at: new Date("2026-01-02T03:04:05Z"),
        last_updated_at: null,
        created_by: null,
        last_updated_by: null,
      },
    ]);
    expect(
      await rows(sql`select created_at = uuid_extract_timestamp(id) as from_id, last_updated_at is null as never_updated
        from account_identifier where account_id = ${ana}`),
    ).toEqual([{ from_id: true, never_updated: true }]);
    // No name keeps an old word.
    expect(
      await rows(sql`select name from (
        select table_name as name from information_schema.tables where table_schema = 'account'
        union all select column_name from information_schema.columns where table_schema = 'account'
        union all select conname from pg_constraint where connamespace = 'account'::regnamespace
        union all select indexname from pg_indexes where schemaname = 'account'
        union all select proname from pg_proc where pronamespace = 'account'::regnamespace
        union all select tgname from pg_trigger where not tgisinternal
      ) names where name like '%authorization_group%' or name like '%punishment_type%' or name like '%membership%'
        or name ~ '(create_at|create_by|last_update_(at|by))' or name like 'punishment_identifier_punishment%' or name like 'punishment_contact%'
        or name in ('punishment_identifier', 'access_action', 'authentication_required_action', 'duration_seconds',
          'read_at', 'sent_at', 'decided_at')`),
    ).toEqual([]);
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([]);
  } finally {
    await old.close();
  }
});

test("every table, the migration and protection libraries' too, keeps who made and last changed each row, and when", async () => {
  const columns = await sql<{ table: string; columns: string }>`select table_name as table,
      string_agg(column_name || ':' || is_nullable || ':' || coalesce(column_default, '-'), ',' order by column_name) as columns
    from information_schema.columns where table_schema = 'account'
      and column_name in ('created_at', 'created_by', 'last_updated_at', 'last_updated_by')
    group by table_name order by table_name`.execute(memory.database);
  const tables = await sql<{ name: string }>`select table_name as name from information_schema.tables
    where table_schema = 'account' order by 1`.execute(memory.database);
  expect(columns.rows.map(({ table }) => table)).toEqual(tables.rows.map(({ name }) => name));
  for (const { columns: shape } of columns.rows)
    expect(shape).toBe("created_at:NO:now(),created_by:YES:-,last_updated_at:YES:-,last_updated_by:YES:-");
  const triggers = await sql<{ count: number }>`select count(*)::int as count from information_schema.triggers
    where trigger_schema = 'account' and trigger_name = 'audit' and event_manipulation = 'UPDATE'`.execute(
    memory.database,
  );
  expect(triggers.rows).toEqual([{ count: columns.rows.length }]);

  // Made as an Application Account: it is who made it; nobody has changed it yet, whatever the insert said.
  const ana = await account("ana");
  const shop = await application(ana.accountId);
  const { id: acting } = await memory.database
    .insertInto("application_account")
    .values({ account_id: ana.accountId, application_id: shop })
    .returning("id")
    .executeTakeFirstOrThrow();
  const audit = () =>
    memory.database
      .selectFrom("rule")
      .select(["created_at", "created_by", "last_updated_at", "last_updated_by"])
      .executeTakeFirstOrThrow();
  await asActor(memory.database, { accountId: ana.accountId, applicationId: shop }, async (transaction) => {
    expect(await readActor(transaction)).toBe(acting);
    await sql`insert into rule (application_id, identifier, last_updated_at, last_updated_by)
      values (${shop}, 'spam', now(), ${acting})`.execute(transaction);
  });
  expect(await readActor(memory.database)).toBeNull();
  const made = await audit();
  expect(made).toEqual({
    created_at: made.created_at,
    created_by: acting,
    last_updated_at: null,
    last_updated_by: null,
  });
  // Its first change sets both, the actor's; who made it and when stay.
  await asActor(memory.database, { accountId: ana.accountId, applicationId: shop }, (transaction) =>
    transaction.updateTable("rule").set({ identifier: "SPAM" }).execute(),
  );
  const first = await audit();
  expect(first).toMatchObject({ created_at: made.created_at, created_by: acting, last_updated_by: acting });
  expect(first.last_updated_at!.getTime()).toBeGreaterThanOrEqual(made.created_at.getTime());
  // Changed by nobody (a system job): the last change is nobody's, at its time; who made it and when stay, even when
  // the update tries to change them.
  await sql`update rule set identifier = 'Spam', created_at = now() - interval '1 day', created_by = null`.execute(
    memory.database,
  );
  const changed = await audit();
  expect(changed).toMatchObject({ created_at: made.created_at, created_by: acting, last_updated_by: null });
  expect(changed.last_updated_at!.getTime()).toBeGreaterThan(first.last_updated_at!.getTime());
  // An update that changes nothing is no change.
  await memory.database.updateTable("rule").set({ identifier: "Spam" }).execute();
  expect(await audit()).toEqual(changed);
  // The Application Account gone, its rows say nobody, without counting as a change.
  await asActor(memory.database, { accountId: ana.accountId, applicationId: shop }, (transaction) =>
    transaction.updateTable("rule").set({ identifier: "spam" }).execute(),
  );
  const before = await audit();
  await memory.database.deleteFrom("application_account").where("id", "=", acting).execute();
  expect(await audit()).toEqual({ ...before, created_by: null, last_updated_by: null });
  await expect(
    asActor(memory.database, { accountId: ana.accountId, applicationId: shop }, async () => undefined),
  ).rejects.toThrow("the account has no Application Account in that Application");
});

test("0008 audits the migration and protection libraries' tables, keeping their rows and their own writes working", async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 7), { table: ACCOUNT_MIGRATION_TABLE });
    await old.database
      .insertInto("rate_limit_bucket")
      .values({ key: "k", tokens: 1, updated_at: new Date(5_000) })
      .execute();
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([
      "0008-audit-everywhere",
      "0009-granular-punishment-actions",
      "0010-audit-column-rename",
      "0011-ban-exception-add",
      "0012-access-kind",
      "0013-type-table",
      "0014-access-type-authentication",
      "0015-language-record",
      "0016-account-schema",
      "0017-sub-application",
      "0018-role-identifier-global",
      "0019-passkey-and-account-key",
    ]);
    for (const table of [
      "account_migration",
      "protection_migration",
      "rate_limit_bucket",
      "spending_cap_usage",
      "used_challenge",
    ] as const) {
      const { rows } = await sql<{ name: string }>`select column_name as name from information_schema.columns
        where table_schema = 'account' and table_name = ${table}
          and column_name in ('created_at', 'created_by', 'last_updated_at', 'last_updated_by') order by 1`.execute(
        old.database,
      );
      expect(
        rows.map(({ name }) => name),
        table,
      ).toEqual(["created_at", "created_by", "last_updated_at", "last_updated_by"]);
    }
    // The libraries keep writing their own rows: the protection library's rate limit, and migrating again.
    await old.database.updateTable("rate_limit_bucket").set({ tokens: 2 }).where("key", "=", "k").execute();
    const bucket = (
      await sql<{
        created_at: Date;
        last_updated_at: Date;
      }>`select created_at, last_updated_at from rate_limit_bucket`.execute(old.database)
    ).rows[0]!;
    expect(bucket.last_updated_at.getTime()).toBeGreaterThanOrEqual(bucket.created_at.getTime());
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([]);
    expect(await migrateProtection(old.database)).toEqual([]);
  } finally {
    await old.close();
  }
});

test("a time that must come after a row's creation does: an issued Punishment's end, an Access's expiry", async () => {
  const ana = await account("ana");
  const shop = await application(ana.accountId);
  const { id: punishmentId } = await memory.database
    .insertInto("punishment")
    .values({ application_id: shop, identifier: "ban" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const { id: ruleId } = await memory.database
    .insertInto("rule")
    .values({ application_id: shop, identifier: "spam" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const { id: issuedId } = await memory.database
    .insertInto("issued_punishment")
    .values({ punishment_id: punishmentId, rule_id: ruleId, created_at: new Date(10_000) })
    .returning("id")
    .executeTakeFirstOrThrow();
  for (const ends_at of [new Date(10_000), new Date(9_000)])
    expect(
      await failure(() =>
        memory.database
          .insertInto("issued_punishment_end")
          .values({ issued_punishment_id: issuedId, ends_at })
          .execute(),
      ),
    ).toMatch(/after/);
  await memory.database
    .insertInto("issued_punishment_end")
    .values({ issued_punishment_id: issuedId, ends_at: new Date(10_001) })
    .execute();
  expect(
    await failure(() =>
      memory.database
        .updateTable("issued_punishment_end")
        .set({ ends_at: new Date(1) })
        .execute(),
    ),
  ).toMatch(/after/);
  const { id: accessId } = await memory.database.transaction().execute(async (transaction) => {
    const made = await transaction
      .insertInto("access")
      .values({ account_id: ana.accountId, application_id: shop, token_hash: "h", created_at: new Date(10_000) })
      .returning("id")
      .executeTakeFirstOrThrow();
    await transaction.insertInto("access_human").values({ access_id: made.id }).execute();
    return made;
  });
  expect(
    await failure(() =>
      memory.database
        .insertInto("access_expiry")
        .values({ access_id: accessId, expires_at: new Date(10_000) })
        .execute(),
    ),
  ).toMatch(/after/);
  await memory.database
    .insertInto("access_expiry")
    .values({ access_id: accessId, expires_at: new Date(10_001) })
    .execute();
});

test("0009 gives the account system's Punishment work its own Actions and ways, the Index Role permitting and the Ban Role prohibiting each", async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 8), { table: ACCOUNT_MIGRATION_TABLE });
    const id = async (database: Kysely<AccountServerDatabase>, query: ReturnType<typeof sql<{ id: string }>>) =>
      (await query.execute(database)).rows[0]!.id;
    const owner = await old.database.transaction().execute(async (transaction) => {
      const created = await id(transaction, sql`insert into account (name) values ('Ana') returning id`);
      await sql`with identifier_row as (insert into identifier (value) values ('ana') returning id)
        insert into account_identifier (account_id, identifier_id) select ${created}, id from identifier_row`.execute(
        transaction,
      );
      await sql`with contact_row as (insert into contact default values returning id),
        email_row as (insert into email (contact_id, address) select id, 'ana@example.com' from contact_row),
        link as (insert into account_contact (account_id, contact_id) select ${created}, id from contact_row returning id),
        method as (insert into authentication_method (account_id) values (${created}) returning id)
        insert into contact_authentication_method (authentication_method_id, account_contact_id)
        select method.id, link.id from method, link`.execute(transaction);
      return created;
    });
    // The account system's Application (it has issued-punishment) as 0.13 set it up, with punishment:write; and
    // another Application with its owner's own punishment:write.
    const [site, shop] = await old.database.transaction().execute(async (transaction) => {
      const made: string[] = [];
      for (const identifier of ["site", "shop"]) {
        const application = await id(
          transaction,
          sql`insert into application (identifier, owner_account_id) values (${identifier}, ${owner}) returning id`,
        );
        made.push(application);
        const punishment = await id(
          transaction,
          sql`insert into action (application_id, identifier) values (${application}, 'punishment') returning id`,
        );
        const write = await id(
          transaction,
          sql`insert into action_write (action_id) values (${punishment}) returning id`,
        );
        await sql`insert into authentication_required_action_write (action_write_id) values (${write})`.execute(
          transaction,
        );
        for (const [role, effect] of [
          ["index", "permission"],
          ["ban", "prohibition"],
        ] as const) {
          const roleId = await id(
            transaction,
            sql`insert into role (application_id, identifier) values (${application}, ${role}) returning id`,
          );
          const link = await id(
            transaction,
            sql`insert into role_action_write (role_id, action_write_id) values (${roleId}, ${write}) returning id`,
          );
          await sql`insert into ${sql.table(`role_action_write_${effect}`)} (role_action_write_id) values (${link})`.execute(
            transaction,
          );
        }
        if (identifier === "site") {
          const issued = await id(
            transaction,
            sql`insert into action (application_id, identifier) values (${application}, 'issued-punishment') returning id`,
          );
          await sql`insert into action_read (action_id) values (${issued})`.execute(transaction);
        }
      }
      return made;
    });
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([
      "0009-granular-punishment-actions",
      "0010-audit-column-rename",
      "0011-ban-exception-add",
      "0012-access-kind",
      "0013-type-table",
      "0014-access-type-authentication",
      "0015-language-record",
      "0016-account-schema",
      "0017-sub-application",
      "0018-role-identifier-global",
      "0019-passkey-and-account-key",
    ]);
    const ways = async (application: string) =>
      (
        await sql<{ way: string }>`select a.identifier || ':' || w.way || ':' || w.authenticated as way from action a
          join (select action_id, 'create' as way, exists (select 1 from authentication_required_action_create r where r.action_create_id = x.id) as authenticated from action_create x
            union all select action_id, 'read', exists (select 1 from authentication_required_action_read r where r.action_read_id = x.id) from action_read x
            union all select action_id, 'write', exists (select 1 from authentication_required_action_write r where r.action_write_id = x.id) from action_write x
            union all select action_id, 'delete', exists (select 1 from authentication_required_action_delete r where r.action_delete_id = x.id) from action_delete x) w
            on w.action_id = a.id
          where a.application_id = ${application} and a.identifier <> 'issued-punishment' order by 1`.execute(
          old.database,
        )
      ).rows.map(({ way }) => way);
    expect(await ways(site!)).toEqual([
      "punishment-role:create:true",
      "punishment-role:delete:true",
      "punishment:create:true",
      "rule-punishment:delete:true",
      "rule-punishment:write:true",
    ]);
    // Another Application's own Actions are its owner's: untouched.
    expect(await ways(shop!)).toEqual(["punishment:write:true"]);
    const links = async (role: string, effect: "permission" | "prohibition") => {
      let count = 0;
      for (const way of ["create", "read", "write", "delete"]) {
        const { rows } = await sql<{
          count: number;
        }>`select count(*)::int as count from ${sql.table(`role_action_${way}`)} l
          join ${sql.table(`role_action_${way}_${effect}`)} t on ${sql.ref(`t.role_action_${way}_id`)} = l.id
          join role r on r.id = l.role_id where r.application_id = ${site!} and r.identifier = ${role}`.execute(
          old.database,
        );
        count += rows[0]!.count;
      }
      return count;
    };
    expect(await links("index", "permission")).toBe(5);
    expect(await links("ban", "prohibition")).toBe(5);
    expect(await links("index", "prohibition")).toBe(0);
    expect(await links("ban", "permission")).toBe(0);
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([]);
  } finally {
    await old.close();
  }
});

test("0010 names the audit columns created_at, created_by, last_updated_at and last_updated_by; a row never changed has no last change", async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 9), { table: ACCOUNT_MIGRATION_TABLE });
    const rows = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(old.database)).rows;
    const [owner] = await old.database.transaction().execute(async (transaction) => {
      const created = (
        await sql<{ id: string }>`insert into account (name) values ('Ana') returning id`.execute(transaction)
      ).rows[0]!.id;
      await sql`with identifier_row as (insert into identifier (value) values ('ana') returning id)
        insert into account_identifier (account_id, identifier_id) select ${created}, id from identifier_row`.execute(
        transaction,
      );
      await sql`with contact_row as (insert into contact default values returning id),
        email_row as (insert into email (contact_id, address) select id, 'ana@example.com' from contact_row),
        link as (insert into account_contact (account_id, contact_id) select ${created}, id from contact_row returning id),
        method as (insert into authentication_method (account_id) values (${created}) returning id)
        insert into contact_authentication_method (authentication_method_id, account_contact_id)
        select method.id, link.id from method, link`.execute(transaction);
      return [created];
    });
    const shop = (
      await rows(
        sql<{
          id: string;
        }>`insert into application (identifier, owner_account_id) values ('shop', ${owner}) returning id`,
      )
    )[0]!.id;
    const acting = (
      await rows(
        sql<{ id: string }>`insert into application_account (account_id, application_id) values (${owner}, ${shop})
          returning id`,
      )
    )[0]!.id;
    // Two Rules made as the Application Account: spam never changed, rudeness changed later by a system job.
    // (The audit trigger read who acts from index.actor until 0016.)
    await old.database.transaction().execute(async (transaction) => {
      await sql`select set_config('index.actor', ${acting}, true)`.execute(transaction);
      await sql`insert into rule (application_id, identifier, create_at)
        values (${shop}, 'spam', '2026-01-02T03:04:05Z'), (${shop}, 'rudeness', '2026-01-02T03:04:05Z')`.execute(
        transaction,
      );
    });
    await sql`update rule set identifier = 'Rudeness' where identifier = 'rudeness'`.execute(old.database);
    const changedAt = (
      await rows(sql<{ at: Date }>`select last_update_at as at from rule where identifier = 'Rudeness'`)
    )[0]!.at;
    await sql`insert into rate_limit_bucket (key, tokens, updated_at) values ('k', 1, ${new Date(5_000)})`.execute(
      old.database,
    );

    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([
      "0010-audit-column-rename",
      "0011-ban-exception-add",
      "0012-access-kind",
      "0013-type-table",
      "0014-access-type-authentication",
      "0015-language-record",
      "0016-account-schema",
      "0017-sub-application",
      "0018-role-identifier-global",
      "0019-passkey-and-account-key",
    ]);
    // Every value kept under its new name; a row never changed has no last change.
    expect(
      await rows(sql`select identifier, created_at, created_by, last_updated_at, last_updated_by from rule order by 1`),
    ).toEqual([
      {
        identifier: "Rudeness",
        created_at: new Date("2026-01-02T03:04:05Z"),
        created_by: acting,
        last_updated_at: changedAt,
        last_updated_by: null,
      },
      {
        identifier: "spam",
        created_at: new Date("2026-01-02T03:04:05Z"),
        created_by: acting,
        last_updated_at: null,
        last_updated_by: null,
      },
    ]);
    expect(
      await rows(sql`select count(*)::int as count from account where last_updated_at is not null
        or last_updated_by is not null`),
    ).toEqual([{ count: 0 }]);
    // No column, constraint, index or function keeps an old name.
    expect(
      await rows(sql`select name from (
        select column_name as name from information_schema.columns where table_schema = 'account'
        union all select conname from pg_constraint where connamespace = 'account'::regnamespace
        union all select indexname from pg_indexes where schemaname = 'account'
        union all select proname from pg_proc where pronamespace = 'account'::regnamespace
        union all select proname || ':source' from pg_proc where pronamespace = 'account'::regnamespace
          and prosrc ~ '(create_at|create_by|last_update_)'
      ) names where name ~ '(create_at|create_by|last_update_)'`),
    ).toEqual([]);
    expect(
      await rows(sql`select conname as name from pg_constraint where conrelid = 'rule'::regclass
        and conname ~ '_(created|last_updated)_' order by 1`),
    ).toEqual([
      { name: "rule_created_at_not_null" },
      { name: "rule_created_by_fkey" },
      { name: "rule_last_updated_by_fkey" },
    ]);
    expect(
      await rows(
        sql`select indexname as name from pg_indexes where indexname = 'application_communication_account_created_at'`,
      ),
    ).toEqual([{ name: "application_communication_account_created_at" }]);
    // Only the 4 audit columns may be empty.
    expect(
      await rows(sql`select distinct column_name as name from information_schema.columns
        where table_schema = 'account' and is_nullable = 'YES' order by 1`),
    ).toEqual([{ name: "created_by" }, { name: "last_updated_at" }, { name: "last_updated_by" }]);

    // From now on: an insert leaves the last change empty, whatever it says; an update fills it.
    await sql`insert into rule (application_id, identifier, last_updated_at, last_updated_by)
      values (${shop}, 'troll', now(), ${acting})`.execute(old.database);
    const troll = async () =>
      (
        await rows(
          sql<{ last_updated_at: Date | null; last_updated_by: string | null }>`select last_updated_at, last_updated_by
            from rule where lower(identifier) = 'troll'`,
        )
      )[0]!;
    expect(await troll()).toEqual({ last_updated_at: null, last_updated_by: null });
    await old.database.transaction().execute(async (transaction) => {
      await sql`select set_config('account.actor', ${acting}, true)`.execute(transaction);
      await sql`update rule set identifier = 'Troll' where identifier = 'troll'`.execute(transaction);
    });
    expect(await troll()).toEqual({ last_updated_at: expect.any(Date), last_updated_by: acting });

    // The protection library's rate-limit bucket keeps its own updated_at (when it last counted the tokens) beside
    // the audit columns, and its writes keep working.
    expect(
      await rows(sql`select string_agg(column_name, ',' order by column_name) as names from information_schema.columns
        where table_schema = 'account' and table_name = 'rate_limit_bucket'`),
    ).toEqual([{ names: "created_at,created_by,id,key,last_updated_at,last_updated_by,tokens,updated_at" }]);
    await old.database
      .updateTable("rate_limit_bucket")
      .set({ tokens: 2, updated_at: new Date(7_000) })
      .where("key", "=", "k")
      .execute();
    expect(
      await rows(sql`select updated_at, last_updated_at is not null as changed from rate_limit_bucket where key = 'k'`),
    ).toEqual([{ updated_at: new Date(7_000), changed: true }]);

    // A table made later gets the same audit columns.
    await sql`create table note (id uuid primary key default uuidv7())`.execute(old.database);
    await sql`select audit_columns('note')`.execute(old.database);
    expect(
      await rows(sql`select string_agg(column_name || ':' || is_nullable, ',' order by column_name) as names
        from information_schema.columns where table_schema = 'account' and table_name = 'note'`),
    ).toEqual([{ names: "created_at:NO,created_by:YES,id:NO,last_updated_at:YES,last_updated_by:YES" }]);
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([]);
  } finally {
    await old.close();
  }
});

test("0011 lets a banned account download its data and read and change its Communication settings in the account system's Application", async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 10), { table: ACCOUNT_MIGRATION_TABLE });
    const id = async (database: Kysely<AccountServerDatabase>, query: ReturnType<typeof sql<{ id: string }>>) =>
      (await query.execute(database)).rows[0]!.id;
    const owner = await old.database.transaction().execute(async (transaction) => {
      const created = await id(transaction, sql`insert into account (name) values ('Ana') returning id`);
      await sql`with identifier_row as (insert into identifier (value) values ('ana') returning id)
        insert into account_identifier (account_id, identifier_id) select ${created}, id from identifier_row`.execute(
        transaction,
      );
      await sql`with contact_row as (insert into contact default values returning id),
        email_row as (insert into email (contact_id, address) select id, 'ana@example.com' from contact_row),
        link as (insert into account_contact (account_id, contact_id) select ${created}, id from contact_row returning id),
        method as (insert into authentication_method (account_id) values (${created}) returning id)
        insert into contact_authentication_method (authentication_method_id, account_contact_id)
        select method.id, link.id from method, link`.execute(transaction);
      return created;
    });
    // The account system's Application (it has issued-punishment) and another one, each with the same Actions, its
    // Index Role permitting and its Ban Role prohibiting every way.
    const wanted = [
      ["account", "read"],
      ["account-export", "read"],
      ["communication-setting", "read"],
      ["communication-setting", "write"],
      ["issued-punishment", "read"],
    ] as const;
    const [site, shop] = await old.database.transaction().execute(async (transaction) => {
      const made: string[] = [];
      for (const identifier of ["site", "shop"]) {
        const application = await id(
          transaction,
          sql`insert into application (identifier, owner_account_id) values (${identifier}, ${owner}) returning id`,
        );
        made.push(application);
        const roles = [];
        for (const [role, effect] of [
          ["index", "permission"],
          ["ban", "prohibition"],
        ] as const)
          roles.push({
            id: await id(
              transaction,
              sql`insert into role (application_id, identifier) values (${application}, ${role}) returning id`,
            ),
            effect,
          });
        for (const [action, way] of wanted) {
          if (identifier === "shop" && action === "issued-punishment") continue;
          await sql`insert into action (application_id, identifier) values (${application}, ${action})
            on conflict do nothing`.execute(transaction);
          const actionId = await id(
            transaction,
            sql`select id from action where application_id = ${application} and identifier = ${action}`,
          );
          const wayId = await id(
            transaction,
            sql`insert into ${sql.table(`action_${way}`)} (action_id) values (${actionId}) returning id`,
          );
          for (const role of roles) {
            const link = await id(
              transaction,
              sql`insert into ${sql.table(`role_action_${way}`)} (role_id, ${sql.ref(`action_${way}_id`)})
                values (${role.id}, ${wayId}) returning id`,
            );
            await sql`insert into ${sql.table(`role_action_${way}_${role.effect}`)} (${sql.ref(`role_action_${way}_id`)})
              values (${link})`.execute(transaction);
          }
        }
      }
      return made;
    });
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([
      "0011-ban-exception-add",
      "0012-access-kind",
      "0013-type-table",
      "0014-access-type-authentication",
      "0015-language-record",
      "0016-account-schema",
      "0017-sub-application",
      "0018-role-identifier-global",
      "0019-passkey-and-account-key",
    ]);
    const links = async (application: string, role: string, effect: "permission" | "prohibition") =>
      (
        await sql<{ link: string }>`select a.identifier || ':' || l.way as link from role r
          join (select role_id, action_read_id as way_id, 'read' as way, id from role_action_read
            union all select role_id, action_write_id, 'write', id from role_action_write) l on l.role_id = r.id
          join (select id, action_id from action_read union all select id, action_id from action_write) w on w.id = l.way_id
          join action a on a.id = w.action_id
          where r.application_id = ${application} and r.identifier = ${role}
            and (exists (select 1 from role_action_read_permission p where p.role_action_read_id = l.id and ${effect} = 'permission')
              or exists (select 1 from role_action_write_permission p where p.role_action_write_id = l.id and ${effect} = 'permission')
              or exists (select 1 from role_action_read_prohibition p where p.role_action_read_id = l.id and ${effect} = 'prohibition')
              or exists (select 1 from role_action_write_prohibition p where p.role_action_write_id = l.id and ${effect} = 'prohibition'))
          order by 1`.execute(old.database)
      ).rows.map(({ link }) => link);
    const all = wanted.map(([action, way]) => `${action}:${way}`).sort();
    // The Ban Role of the account system's Application prohibits them no more; nothing else changes.
    expect(await links(site!, "ban", "prohibition")).toEqual(["account:read", "issued-punishment:read"]);
    expect(await links(site!, "index", "permission")).toEqual(all);
    // Another Application's Roles are its owner's: untouched (0018 prefixes their identifiers with its own).
    expect(await links(shop!, "shop-ban", "prohibition")).toEqual(
      all.filter((link) => link !== "issued-punishment:read"),
    );
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([]);
  } finally {
    await old.close();
  }
});

test("0012 gives every Access exactly one kind for good: sign-ins human, Create Access keys application", async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  try {
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 11), { table: ACCOUNT_MIGRATION_TABLE });
    const id = async (database: Kysely<AccountServerDatabase>, query: ReturnType<typeof sql<{ id: string }>>) =>
      (await query.execute(database)).rows[0]!.id;
    const owner = await old.database.transaction().execute(async (transaction) => {
      const created = await id(transaction, sql`insert into account (name) values ('Ana') returning id`);
      await sql`with identifier_row as (insert into identifier (value) values ('ana') returning id)
        insert into account_identifier (account_id, identifier_id) select ${created}, id from identifier_row`.execute(
        transaction,
      );
      await sql`with contact_row as (insert into contact default values returning id),
        email_row as (insert into email (contact_id, address) select id, 'ana@example.com' from contact_row),
        link as (insert into account_contact (account_id, contact_id) select ${created}, id from contact_row returning id),
        method as (insert into authentication_method (account_id) values (${created}) returning id)
        insert into contact_authentication_method (authentication_method_id, account_contact_id)
        select method.id, link.id from method, link`.execute(transaction);
      return created;
    });
    const site = await id(
      old.database,
      sql`insert into application (identifier, owner_account_id) values ('site', ${owner}) returning id`,
    );
    const made = new Date("2026-12-01T10:00:00Z");
    const later = new Date("2026-12-02T10:00:00Z");
    // An Access as the code of 0011 made it: signing in records an Authentication at its creation, in the same
    // transaction; Create Access records none (one may come later, when the key confirms an Action).
    const access = (authentication: { authenticatedAt: Date; createdAt: Date } | null, expiresAt?: Date) =>
      old.database.transaction().execute(async (transaction) => {
        const accessId = await id(
          transaction,
          sql`insert into access (account_id, application_id, token_hash, created_at)
            values (${owner}, ${site}, ${crypto.randomUUID()}, ${made}) returning id`,
        );
        if (authentication)
          await sql`insert into access_authentication (access_id, authenticated_at, created_at)
            values (${accessId}, ${authentication.authenticatedAt}, ${authentication.createdAt})`.execute(transaction);
        if (expiresAt)
          await sql`insert into access_expiry (access_id, expires_at) values (${accessId}, ${expiresAt})`.execute(
            transaction,
          );
        return accessId;
      });
    const signIn = await access({ authenticatedAt: made, createdAt: made });
    // Authenticated again later: the row made with the Access stays, its time moves.
    const signInAuthenticatedAgain = await access({ authenticatedAt: later, createdAt: new Date(made.getTime() + 40) });
    // Copied by 0002 from the old column: made at that migration, the time still the Access's creation.
    const signInCopied = await access({ authenticatedAt: made, createdAt: later });
    const key = await access(null);
    const keyWithExpiry = await access(null, later);
    const keyAuthenticatedLater = await access({ authenticatedAt: later, createdAt: later });
    expect(await migrate(old.database, accountMigrations.slice(0, 12), { table: ACCOUNT_MIGRATION_TABLE })).toEqual([
      "0012-access-kind",
    ]);
    const kinds = async () =>
      Object.fromEntries(
        (
          await sql<{ id: string; kind: string }>`select access.id, access_kind.identifier as kind from access
            join access_kind on access_kind.id = access.access_kind_id`.execute(old.database)
        ).rows.map((row) => [row.id, row.kind]),
      );
    expect(await kinds()).toEqual({
      [signIn]: "human",
      [signInAuthenticatedAgain]: "human",
      [signInCopied]: "human",
      [key]: "application",
      [keyWithExpiry]: "application",
      [keyAuthenticatedLater]: "application",
    });
    // Giving kinds changed no Access: none has a last change.
    expect(
      (
        await sql<{
          count: number;
        }>`select count(*)::int as count from access where last_updated_at is not null`.execute(old.database)
      ).rows,
    ).toEqual([{ count: 0 }]);
    // The kinds are three rows of identifiers, unique without regard to case, audited like every table.
    expect(
      (await sql<{ identifier: string }>`select identifier from access_kind order by id`.execute(old.database)).rows,
    ).toEqual([{ identifier: "human" }, { identifier: "artificial-intelligence" }, { identifier: "application" }]);
    expect(await failure(() => sql`insert into access_kind (identifier) values ('Human')`.execute(old.database))).toBe(
      "access_kind_identifier_check",
    );
    expect(await failure(() => sql`insert into access_kind (identifier) values ('human')`.execute(old.database))).toBe(
      "access_kind_identifier_key",
    );
    // Every Access has exactly one: none is refused, and it never changes.
    expect(
      await failure(() =>
        sql`insert into access (account_id, application_id, token_hash) values (${owner}, ${site}, 'none')`.execute(
          old.database,
        ),
      ),
    ).toMatch(/23502/);
    expect(
      await failure(() =>
        sql`update access set access_kind_id = (select id from access_kind where identifier = 'artificial-intelligence')
          where id = ${key}`.execute(old.database),
      ),
    ).toMatch(/an access keeps its kind/);
    await sql`update access set token_hash = 'changed' where id = ${key}`.execute(old.database);
    // A kind in use can't go.
    expect(
      await failure(() => sql`delete from access_kind where identifier = 'application'`.execute(old.database)),
    ).toBe("access_access_kind_id_fkey");
    // 0013 carries the kinds over as type tables.
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([
      "0013-type-table",
      "0014-access-type-authentication",
      "0015-language-record",
      "0016-account-schema",
      "0017-sub-application",
      "0018-role-identifier-global",
      "0019-passkey-and-account-key",
    ]);
    const types = async () =>
      Object.fromEntries(
        (
          await sql<{ id: string; type: string }>`select access_id as id, 'human' as type from access_human
            union all select access_id, 'artificial-intelligence' from access_artificial_intelligence
            union all select access_id, 'application' from access_application`.execute(old.database)
        ).rows.map((row) => [row.id, row.type]),
      );
    expect(await types()).toEqual({
      [signIn]: "human",
      [signInAuthenticatedAgain]: "human",
      [signInCopied]: "human",
      [key]: "application",
      [keyWithExpiry]: "application",
      [keyAuthenticatedLater]: "application",
    });
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([]);
  } finally {
    await old.close();
  }
});

test("0013 makes every type value a table of its own, carrying every row over; refuses what has no table", async () => {
  const build = async () => {
    const old = await createMemoryDatabase<AccountServerDatabase>();
    await migrateProtection(old.database);
    await migrate(old.database, accountMigrations.slice(0, 12), { table: ACCOUNT_MIGRATION_TABLE });
    const id = async (database: Kysely<AccountServerDatabase>, query: ReturnType<typeof sql<{ id: string }>>) =>
      (await query.execute(database)).rows[0]!.id;
    const person = (name: string) =>
      old.database.transaction().execute(async (transaction) => {
        const created = await id(transaction, sql`insert into account (name) values (${name}) returning id`);
        await sql`with identifier_row as (insert into identifier (value) values (${name.toLowerCase()}) returning id)
          insert into account_identifier (account_id, identifier_id) select ${created}, id from identifier_row`.execute(
          transaction,
        );
        await sql`with contact_row as (insert into contact default values returning id),
          email_row as (insert into email (contact_id, address) select id, ${`${name.toLowerCase()}@example.com`} from contact_row),
          link as (insert into account_contact (account_id, contact_id) select ${created}, id from contact_row returning id),
          method as (insert into authentication_method (account_id) values (${created}) returning id)
          insert into contact_authentication_method (authentication_method_id, account_contact_id)
          select method.id, link.id from method, link`.execute(transaction);
        return created;
      });
    const ana = await person("Ana");
    const bea = await person("Bea");
    const site = await id(
      old.database,
      sql`insert into application (identifier, owner_account_id) values ('site', ${ana}) returning id`,
    );
    const made = new Date("2026-12-01T10:00:00Z");
    const access = async (kind: string) =>
      id(
        old.database,
        sql`insert into access (account_id, application_id, token_hash, created_at, access_kind_id)
          values (${ana}, ${site}, ${crypto.randomUUID()}, ${made}, (select id from access_kind where identifier = ${kind}))
          returning id`,
      );
    const accesses = {
      human: await access("human"),
      artificialIntelligence: await access("artificial-intelligence"),
      application: await access("application"),
    };
    // A Communication only in the bell, besides those seeded (Authentication Codes only on Contacts).
    const bellOnly = await id(
      old.database,
      sql`insert into communication (identifier) values ('welcome') returning id`,
    );
    await sql`delete from communication_communication_type where communication_id = ${bellOnly}
      and communication_type_id = (select id from communication_type where identifier = 'contact')`.execute(
      old.database,
    );
    // An upheld Punishment Review decision.
    const rule = await id(
      old.database,
      sql`insert into rule (application_id, identifier) values (${site}, 'spam') returning id`,
    );
    const punishment = await id(
      old.database,
      sql`insert into punishment (application_id, identifier) values (${site}, 'warning') returning id`,
    );
    const issued = await id(
      old.database,
      sql`insert into issued_punishment (rule_id, punishment_id) values (${rule}, ${punishment}) returning id`,
    );
    const review = await id(
      old.database,
      sql`insert into punishment_review (issued_punishment_id, statement) values (${issued}, 'Not me.') returning id`,
    );
    const decision = await id(
      old.database,
      sql`insert into punishment_review_decision (punishment_review_id, punishment_review_outcome_id)
        values (${review}, (select id from punishment_review_outcome where identifier = 'upheld')) returning id`,
    );
    // Inactivity warnings: Ana at six and three months, Bea at one.
    for (const [account, stage] of [
      [ana, "six-months"],
      [ana, "three-months"],
      [bea, "one-month"],
    ] as const)
      await sql`insert into inactivity_warning (account_id, inactivity_warning_stage_id)
        values (${account}, (select id from inactivity_warning_stage where identifier = ${stage}))`.execute(
        old.database,
      );
    // Languages: the site speaks English, Portuguese and French (only the first two have tables); Ana chose
    // Portuguese, Bea French.
    await sql`insert into language (identifier) values ('pt'), ('fr')`.execute(old.database);
    await sql`insert into application_language (application_id, language_id)
      select ${site}, id from language`.execute(old.database);
    await sql`insert into account_language (account_id, language_id)
      values (${ana}, (select id from language where identifier = 'pt')),
        (${bea}, (select id from language where identifier = 'fr'))`.execute(old.database);
    // An Avatar in PNG, kept with its creation time.
    const branch = await id(old.database, sql`insert into branch (identifier) values ('development') returning id`);
    const area = await id(old.database, sql`insert into file_area (identifier) values ('account') returning id`);
    const thing = await id(old.database, sql`insert into file_thing (identifier) values ('avatar') returning id`);
    const file = await id(
      old.database,
      sql`insert into file (application_id, branch_id, file_area_id, file_thing_id, file_type_id, byte_size, created_at)
        values (${site}, ${branch}, ${area}, ${thing}, (select id from file_type where identifier = 'png'), 10, ${made})
        returning id`,
    );
    return { old, id, site, branch, area, thing, ana, bea, accesses, bellOnly, decision, file, made };
  };

  const carried = await build();
  const { old } = carried;
  try {
    expect(await migrate(old.database, accountMigrations.slice(0, 13), { table: ACCOUNT_MIGRATION_TABLE })).toEqual([
      "0013-type-table",
    ]);
    const rows = async (table: string, column: string) =>
      (
        await sql<{ value: string }>`select ${sql.ref(column)} as value from ${sql.table(table)} order by 1`.execute(
          old.database,
        )
      ).rows.map(({ value }) => value);
    expect(await rows("access_human", "access_id")).toEqual([carried.accesses.human]);
    expect(await rows("access_artificial_intelligence", "access_id")).toEqual([
      carried.accesses.artificialIntelligence,
    ]);
    expect(await rows("access_application", "access_id")).toEqual([carried.accesses.application]);
    // Carried with their Access's creation time.
    expect((await sql<{ created_at: Date }>`select created_at from access_human`.execute(old.database)).rows).toEqual([
      { created_at: carried.made },
    ]);
    const named = async (table: string) =>
      (
        await sql<{ identifier: string }>`select communication.identifier from ${sql.table(table)} pair
          join communication on communication.id = pair.communication_id order by 1`.execute(old.database)
      ).rows.map(({ identifier }) => identifier);
    expect(await named("communication_application")).toEqual([
      "contact-added",
      "inactivity-warning",
      "punishment-issued",
      "punishment-lifted",
      "punishment-review-decided",
      "welcome",
    ]);
    expect(await named("communication_contact")).toEqual([
      "authentication-code",
      "contact-added",
      "inactivity-warning",
      "punishment-issued",
      "punishment-lifted",
      "punishment-review-decided",
    ]);
    expect(await rows("punishment_review_decision_upheld", "punishment_review_decision_id")).toEqual([
      carried.decision,
    ]);
    expect(await rows("inactivity_warning_six_months", "account_id")).toEqual([carried.ana]);
    expect(await rows("inactivity_warning_three_months", "account_id")).toEqual([carried.ana]);
    expect(await rows("inactivity_warning_one_month", "account_id")).toEqual([carried.bea]);
    expect(await rows("application_language_english", "application_id")).toEqual([carried.site]);
    expect(await rows("application_language_portuguese", "application_id")).toEqual([carried.site]);
    expect(await rows("account_language_portuguese", "account_id")).toEqual([carried.ana]);
    // French has no table: Bea is written to in English, as before when the site stopped speaking it.
    expect(await rows("account_language_english", "account_id")).toEqual([]);
    expect(await rows("file_png", "file_id")).toEqual([carried.file]);
    expect(await rows("file_account_avatar", "file_id")).toEqual([carried.file]);
    // Nothing of the lookup tables is left.
    const left = await sql<{ name: string }>`select table_name as name from information_schema.tables
      where table_schema = 'account' and table_name in ('access_kind', 'communication_type',
        'communication_communication_type', 'punishment_review_outcome', 'inactivity_warning', 'inactivity_warning_stage',
        'file_type', 'file_area', 'file_thing', 'language', 'account_language', 'application_language')`.execute(
      old.database,
    );
    expect(left.rows).toEqual([]);
    // A new Communication still goes on every type, and the bell still takes only those on the application type.
    const news = await carried.id(
      old.database,
      sql`insert into communication (identifier) values ('news') returning id`,
    );
    expect(await named("communication_contact")).toContain("news");
    expect(await named("communication_application")).toContain("news");
    await sql`insert into application_account (account_id, application_id) values (${carried.ana}, ${carried.site})
      on conflict do nothing`.execute(old.database);
    expect(
      await failure(() =>
        sql`insert into application_communication (account_id, application_id, communication_id)
          values (${carried.ana}, ${carried.site}, (select id from communication where identifier = 'authentication-code'))`.execute(
          old.database,
        ),
      ),
    ).toMatch(/a communication goes only on its types/);
    expect(news).toMatch(/^[0-9a-f-]{36}$/);
    expect(await migrate(old.database, accountMigrations.slice(0, 13), { table: ACCOUNT_MIGRATION_TABLE })).toEqual([]);
  } finally {
    await old.close();
  }

  // A file whose type or use has no table stops the migration, changing nothing.
  for (const [what, message] of [
    ["type", "a file has a type without its own table"],
    ["use", "a file has a use without its own table"],
  ] as const) {
    const refused = await build();
    try {
      if (what === "type")
        await sql`with made as (insert into file_type (identifier, content_type, extension)
          values ('file-pdf', 'application/pdf', 'pdf') returning id)
          update file set file_type_id = (select id from made)`.execute(refused.old.database);
      else await sql`update file_thing set identifier = 'document'`.execute(refused.old.database);
      expect(await failure(() => migrateAccount(refused.old.database, { keyring }))).toMatch(message);
      expect(
        await migrate(refused.old.database, accountMigrations.slice(0, 12), { table: ACCOUNT_MIGRATION_TABLE }),
      ).toEqual([]);
    } finally {
      await refused.old.close();
    }
  }
});

/** A database migrated up to (not including) migration `count`, with a whole account made the way that code did. */
const earlier = async (count: number) => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  await migrateProtection(old.database);
  await migrate(old.database, accountMigrations.slice(0, count), { table: ACCOUNT_MIGRATION_TABLE });
  const id = async (database: Kysely<AccountServerDatabase>, query: ReturnType<typeof sql<{ id: string }>>) =>
    (await query.execute(database)).rows[0]!.id;
  const person = (name: string) =>
    old.database.transaction().execute(async (transaction) => {
      const created = await id(transaction, sql`insert into account (name) values (${name}) returning id`);
      await sql`with identifier_row as (insert into identifier (value) values (${name.toLowerCase()}) returning id)
        insert into account_identifier (account_id, identifier_id) select ${created}, id from identifier_row`.execute(
        transaction,
      );
      await sql`with contact_row as (insert into contact default values returning id),
        email_row as (insert into email (contact_id, address) select id, ${`${name.toLowerCase()}@example.com`} from contact_row),
        link as (insert into account_contact (account_id, contact_id) select ${created}, id from contact_row returning id),
        method as (insert into authentication_method (account_id) values (${created}) returning id)
        insert into contact_authentication_method (authentication_method_id, account_contact_id)
        select method.id, link.id from method, link`.execute(transaction);
      return created;
    });
  return { old, id, person };
};

test("0014 makes writing an Access's type ask for a recent Authentication in the account system's Application only", async () => {
  const { old, id, person } = await earlier(13);
  try {
    const ana = await person("Ana");
    // The account system's Application (it has issued-punishment) and another with an Action of the same name.
    const way = (application: string, identifier: string, chosen: "read" | "write") =>
      old.database.transaction().execute(async (transaction) => {
        const action = await id(
          transaction,
          sql`insert into action (application_id, identifier) values (${application}, ${identifier}) returning id`,
        );
        return id(
          transaction,
          sql`insert into ${sql.table(`action_${chosen}`)} (action_id) values (${action}) returning id`,
        );
      });
    const writeWay = (application: string) => way(application, "access-type", "write");
    const site = await id(
      old.database,
      sql`insert into application (identifier, owner_account_id) values ('site', ${ana}) returning id`,
    );
    await way(site, "issued-punishment", "read");
    const shop = await id(
      old.database,
      sql`insert into application (identifier, owner_account_id) values ('shop', ${ana}) returning id`,
    );
    const siteWay = await writeWay(site);
    const shopWay = await writeWay(shop);
    expect(await migrate(old.database, accountMigrations.slice(0, 14), { table: ACCOUNT_MIGRATION_TABLE })).toEqual([
      "0014-access-type-authentication",
    ]);
    const required = async () =>
      (
        await sql<{ id: string }>`select action_write_id as id from authentication_required_action_write`.execute(
          old.database,
        )
      ).rows.map((row) => row.id);
    expect(await required()).toEqual([siteWay]);
    expect(shopWay).not.toBe(siteWay);
  } finally {
    await old.close();
  }
});

test("0015 makes languages rows of one table, carrying every choice over; every account then has exactly one", async () => {
  const { old, id, person } = await earlier(14);
  try {
    const ana = await person("Ana");
    const bea = await person("Bea");
    const cid = await person("Cid");
    const site = await id(
      old.database,
      sql`insert into application (identifier, owner_account_id) values ('site', ${ana}) returning id`,
    );
    const shop = await id(
      old.database,
      sql`insert into application (identifier, owner_account_id) values ('shop', ${ana}) returning id`,
    );
    const made = new Date("2026-12-01T10:00:00Z");
    // The site speaks English and Portuguese, the shop English; Ana chose Portuguese, Bea English,
    // Cid nothing.
    const anaChoice = await id(
      old.database,
      sql`insert into account_language_portuguese (account_id, created_at, created_by)
        values (${ana}, ${made}, null) returning id`,
    );
    await sql`insert into account_language_english (account_id, created_at) values (${bea}, ${made})`.execute(
      old.database,
    );
    await sql`insert into application_language_english (application_id) values (${site}), (${shop})`.execute(
      old.database,
    );
    await sql`insert into application_language_portuguese (application_id) values (${site})`.execute(old.database);
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([
      "0015-language-record",
      "0016-account-schema",
      "0017-sub-application",
      "0018-role-identifier-global",
      "0019-passkey-and-account-key",
    ]);
    const chosen = await sql<{ account_id: string; identifier: string; id: string; created_at: Date }>`
      select chosen.account_id, language.identifier, chosen.id, chosen.created_at from account_language chosen
      join language on language.id = chosen.language_id`.execute(old.database);
    const byAccount = Object.fromEntries(chosen.rows.map((row) => [row.account_id, row]));
    expect(byAccount[ana]).toEqual({ account_id: ana, identifier: "pt", id: anaChoice, created_at: made });
    expect(byAccount[bea]).toMatchObject({ identifier: "en", created_at: made });
    // Cid had none: English, the default.
    expect(byAccount[cid]).toMatchObject({ identifier: "en" });
    expect(chosen.rows).toHaveLength(3);
    // Carried over, none of them changed.
    expect(
      (
        await sql<{
          count: number;
        }>`select count(*)::int as count from account_language where last_updated_at is not null`.execute(old.database)
      ).rows,
    ).toEqual([{ count: 0 }]);
    const spoken = await sql<{ application_id: string; identifier: string }>`
      select spoken.application_id, language.identifier from application_language spoken
      join language on language.id = spoken.language_id order by 1, 2`.execute(old.database);
    expect(spoken.rows).toEqual(
      [
        { application_id: site, identifier: "en" },
        { application_id: site, identifier: "pt" },
        { application_id: shop, identifier: "en" },
      ].sort((one, other) =>
        `${one.application_id} ${one.identifier}`.localeCompare(`${other.application_id} ${other.identifier}`),
      ),
    );
    const left = await sql<{ name: string }>`select table_name as name from information_schema.tables
      where table_schema = 'account' and table_name like '%language\\_%' order by 1`.execute(old.database);
    expect(left.rows).toEqual([]);
    // A new account gets English; the check holds.
    const dan = await person("Dan");
    expect(
      (
        await sql<{ identifier: string }>`select language.identifier from account_language
          join language on language.id = account_language.language_id where account_id = ${dan}`.execute(old.database)
      ).rows,
    ).toEqual([{ identifier: "en" }]);
    expect(
      await failure(() => sql`delete from account_language where account_id = ${dan}`.execute(old.database)),
    ).toMatch(/account has 0 type rows \(exactly-one\)/);
    expect(await migrateBeforeFieldEncryption(old.database)).toEqual([]);
  } finally {
    await old.close();
  }
});

/** Everything a schema of the account system is made of, to compare two databases (names, definitions, settings). */
const catalog = async (database: Kysely<AccountServerDatabase>) => {
  const rows = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(database)).rows;
  return {
    schemas: await rows(sql`select nspname from pg_namespace
      where nspname <> 'information_schema' and nspname not like 'pg\\_%' order by 1`),
    columns: await rows(sql`select table_schema, table_name, column_name, data_type, is_nullable, column_default
      from information_schema.columns where table_schema in ('account', 'index') order by 1, 2, 3`),
    constraints: await rows(sql`select connamespace::regnamespace::text as schema, conrelid::regclass::text as owner,
      conname, pg_get_constraintdef(oid) as definition, condeferrable, condeferred from pg_constraint
      where connamespace in (select oid from pg_namespace where nspname in ('account', 'index')) order by 1, 2, 3`),
    indexes: await rows(sql`select schemaname, indexname, indexdef from pg_indexes
      where schemaname in ('account', 'index') order by 1, 2`),
    triggers: await rows(sql`select tgrelid::regclass::text as owner, tgname, tgfoid::regproc::text as function,
      tgdeferrable, tginitdeferred, tgenabled from pg_trigger where not tgisinternal order by 1, 2`),
    functions: await rows(sql`select pronamespace::regnamespace::text as schema, oid::regprocedure::text as signature,
      proconfig, prosrc from pg_proc
      where pronamespace in (select oid from pg_namespace where nspname in ('account', 'index')) order by 1, 2`),
    defaults: await rows(sql`select setconfig from pg_db_role_setting
      where setdatabase = (select oid from pg_database where datname = current_database()) order by 1`),
  };
};

/** A database as 0015 left it (everything in index), with the protection's tables too. */
const before0016 = async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  await migrateProtection(old.database);
  await migrate(old.database, accountMigrations.slice(0, 15), { table: ACCOUNT_MIGRATION_TABLE });
  return old;
};

test("0016 moves the account system from index into its own schema, account; index and its defaults go once empty", async () => {
  const old = await before0016();
  try {
    await plainly(old.database).insertInto("identifier").values({ value: "Ana" }).execute();
    await sql`create role backup_reader`.execute(old.database);
    await sql`grant usage on schema index to backup_reader; grant select on all tables in schema index to backup_reader;
      alter default privileges in schema index grant select on tables to backup_reader`.execute(old.database);
    // What createDatabase({ schema: "account" }) gives every connection of the account site.
    await sql`set search_path to "account", "public"`.execute(old.database);
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual([
      "account/0016-account-schema",
      "account/0017-sub-application",
      "account/0018-role-identifier-global",
      "account/0019-passkey-and-account-key",
      "account/0020-field-encryption",
      "account/0021-declared-communication",
      "account/0022-application-closed",
    ]);
    const rows = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(old.database)).rows;
    expect(await rows(sql`select nspname from pg_namespace where nspname in ('public', 'index', 'account')`)).toEqual([
      { nspname: "account" },
    ]);
    // Every table, the migration and protection libraries' too, with its rows.
    expect(
      await rows(sql`select table_name as name from information_schema.tables
        where table_name in ('account_migration', 'protection_migration', 'rate_limit_bucket', 'identifier')
        and table_schema = 'account' order by 1`),
    ).toEqual([
      { name: "account_migration" },
      { name: "identifier" },
      { name: "protection_migration" },
      { name: "rate_limit_bucket" },
    ]);
    expect(await readTestIdentifiers(old.database)).toEqual(["Ana"]);
    // Every function is in account, each one that pins a search path pins account, and none still names index.
    expect(
      await rows(sql`select count(*)::int as count from pg_proc where pronamespace = 'account'::regnamespace
        and array_to_string(proconfig, ',') like '%search_path%' and array_to_string(proconfig, ',') <> 'search_path=account'`),
    ).toEqual([{ count: 0 }]);
    expect(
      await rows(sql`select proname from pg_proc where pronamespace = 'account'::regnamespace
        and (prosrc like '%index.actor%' or prosrc like '%schema = ''index''%')`),
    ).toEqual([]);
    // New sessions start in account, the backup reader's too, and it reads every table of account, new ones included.
    expect(
      await rows(sql`select setrole::regrole::text as role, setconfig from pg_db_role_setting
        where setdatabase in (0, (select oid from pg_database where datname = current_database())) order by 1`),
    ).toEqual(
      [
        { role: "-", setconfig: ["search_path=account"] },
        { role: "backup_reader", setconfig: ["search_path=account"] },
        {
          role: (await rows(sql<{ role: string }>`select current_user::text as role`))[0]!.role,
          setconfig: ["search_path=account"],
        },
      ].sort((one, other) => one.role.localeCompare(other.role)),
    );
    await sql`create table account.later (id uuid primary key)`.execute(old.database);
    expect(
      await rows(sql`select has_schema_privilege('backup_reader', 'account', 'usage') as schema,
        has_table_privilege('backup_reader', 'account.identifier', 'select') as moved,
        has_table_privilege('backup_reader', 'account.later', 'select') as later`),
    ).toEqual([{ schema: true, moved: true, later: true }]);
    await sql`drop table account.later`.execute(old.database);
    // The constraints still hold: identifiers unique without regard to case, an account's parts checked at commit.
    expect(
      await failure(async () =>
        old.database
          .insertInto("identifier")
          .values(await encryptIdentifierValue(keyring, "ANA"))
          .execute(),
      ),
    ).toMatch(/identifier/);
    expect(
      await failure(async () =>
        old.database
          .insertInto("account")
          .values({ name_ciphertext: await encryptAccountName(keyring, "Nobody") })
          .execute(),
      ),
    ).toMatch(/an account needs an identifier/);
    // The audit trigger still knows who acts (asActor's setting, account.actor).
    const ana = await createTestAccount(old.database, "Bea");
    const site = await createTestApplication(old.database, ana.accountId);
    await joinTestApplication(old.database, { accountId: ana.accountId, applicationId: site });
    await asActor(old.database, { accountId: ana.accountId, applicationId: site }, async (transaction) => {
      expect(await readActor(transaction)).not.toBeNull();
      await transaction
        .updateTable("account")
        .set({ name_ciphertext: await encryptAccountName(keyring, "Bea B") })
        .where("id", "=", ana.accountId)
        .execute();
    });
    const changed = await old.database
      .selectFrom("account")
      .select(["last_updated_by"])
      .where("id", "=", ana.accountId)
      .executeTakeFirstOrThrow();
    expect(changed.last_updated_by).not.toBeNull();
    // Migrating again changes nothing.
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual([]);
  } finally {
    await old.close();
  }
});

test("0016 leaves what isn't the account system's in index (a main site's tables), and the database's defaults with it", async () => {
  const old = await before0016();
  try {
    await sql`create table index.page (id uuid primary key default uuidv7()); insert into index.page default values`.execute(
      old.database,
    );
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual([
      "account/0016-account-schema",
      "account/0017-sub-application",
      "account/0018-role-identifier-global",
      "account/0019-passkey-and-account-key",
      "account/0020-field-encryption",
      "account/0021-declared-communication",
      "account/0022-application-closed",
    ]);
    const rows = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(old.database)).rows;
    expect(
      await rows(sql`select table_name as name from information_schema.tables where table_schema = 'index'`),
    ).toEqual([{ name: "page" }]);
    expect(await rows(sql`select count(*)::int as count from index.page`)).toEqual([{ count: 1 }]);
    expect(
      await rows(sql`select setconfig from pg_db_role_setting
        where setdatabase = (select oid from pg_database where datname = current_database()) and setrole = 0`),
    ).toEqual([{ setconfig: ["search_path=index"] }]);
    expect(await old.database.selectFrom("account").select("id").execute()).toEqual([]);
  } finally {
    await old.close();
  }
});

test("a database made fresh ends exactly as one carried over by 0016", async () => {
  const old = await before0016();
  try {
    await migrateAccountSystem(old.database, { keyring });
    expect(await catalog(old.database)).toEqual(await catalog(memory.database));
    expect((await catalog(memory.database)).schemas).toEqual([{ nspname: "account" }]);
  } finally {
    await old.close();
  }
});

test("every migration keeps the SQL it was applied with, or a code migration its checksum: it never changes", () => {
  expect(
    Object.fromEntries(
      accountMigrations.map((migration) => [
        migration.name,
        "sql" in migration ? createHash("sha256").update(migration.sql).digest("hex") : `code:${migration.checksum}`,
      ]),
    ),
  ).toEqual({
    "0001-account-model": "d0eeaeeadefecf13e84b929d837cf71591cdd178d5b278e63f191c00f21baf0f",
    "0002-punishment-and-identifier": "28f2e8bc1f848372b78e800f83aa03907928be366c5315fc1806038c032bdb81",
    "0003-language-and-kind": "d5708db7800f7fe9db56c879288f354e16a0a90be0ec0c005de6c2b12c0f2bbe",
    "0004-communication-type-and-contact": "e0f29ede41fcc46fa7679503bd9741d9eac1490343602844ba69cc2567f91b68",
    "0005-index-schema": "3101e4fd482dd39660d3dac69aa507144e1ebab7397e273ddd4f9b7f53ebc806",
    "0006-punishment-lifted": "cceb7e6aa52e60684d69e9513d0ad742ed7f6ad2040e083bf465f2aa78572a21",
    "0007-role-and-way": "221fbf46d270b51747ac95df4cfe9f63c052c484d1401eab17855c78c2d1a8be",
    "0008-audit-everywhere": "05bb68dc9b4b3e5c17f443c3cd1805d736be9de0d78036ad16f9298eebbc65d5",
    "0009-granular-punishment-actions": "563775e47bdc582d085190bd78023775dab4d34f37523b5e59701c2522bfde83",
    "0010-audit-column-rename": "5a21fb7cbe37bfb2160be258dcc8e90b571f3178957a6a8df92d590e08751af4",
    "0011-ban-exception-add": "5d92f9c47f14b1dac2e16956138b67b08b4eb841c7007c2f28b65831e55bce89",
    "0012-access-kind": "158626279c722cf379c8a3a6a721a1943c4d09283f91a46861a1bde91d065c77",
    "0013-type-table": "8d84fe6cc52b393214349a02e00877065cc6929ba8f74d90e3de39c22215ab97",
    "0014-access-type-authentication": "139dd0908d7f0d47b2791f19d50c4513fc48495c637f2e4c7636c4f32ad8d7f5",
    "0015-language-record": "7e26619b246cbc6d38b3bb32c38449a0d10ba27096b3f5c7e1157c2d28ac120f",
    "0016-account-schema": "80e79556eb976dab9920b9f17f33b4e268112e1f0d5cd2964d31e2c487ae49ce",
    "0017-sub-application": "e1a44c616bd1ceac7313c35446830e275bfc40cbd5a481e29c0205e4e8a87117",
    "0018-role-identifier-global": "ed04752e0f887a39c0fc51202adc27662023b8356015cc7888ddc18039dcf709",
    "0019-passkey-and-account-key": "b016ff01d9c433bcda4789c0d4f9c4fba8c158d90c2681da0a41abb00101ae9b",
    "0020-field-encryption": "code:1",
    "0021-declared-communication": "2164870d2e1aa18bfeb9bf8040cc3132a9179621bd5f0f80cad797d3c42baa85",
    "0022-application-closed": "0b645eef7099105a7959d4f7b669623067856b1c96c17154aa8dd5b1a4711eeb",
  });
});

test("the schema helpers write the account system's own audit and type count functions: a fresh database's catalog stays the same", async () => {
  const before = await catalog(memory.database);
  await migrate(
    memory.database,
    [
      {
        name: "0001-schema-helpers",
        sql: `${auditMigration({ schema: "account", actorTable: "application_account" })}${typeCountMigration("account")}`,
      },
    ],
    { table: "schema_helper_migration" },
  );
  await sql`drop table schema_helper_migration`.execute(memory.database);
  expect(await catalog(memory.database)).toEqual(before);
});

/** A database as 0016 left it, with an owner's Application, one Role and a Ban Punishment in it. */
const before0017 = async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  await migrateProtection(old.database);
  await migrate(old.database, accountMigrations.slice(0, 16), { table: ACCOUNT_MIGRATION_TABLE });
  return old;
};

test("a database made fresh ends exactly as one carried over by 0017, its rows kept", async () => {
  const old = await before0017();
  try {
    await sql`set search_path to "account", "public"`.execute(old.database);
    const ana = await createPlainTestAccount(plainly(old.database), "Ana");
    const site = await createTestApplication(old.database, ana.accountId, "site");
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual([
      "account/0017-sub-application",
      "account/0018-role-identifier-global",
      "account/0019-passkey-and-account-key",
      "account/0020-field-encryption",
      "account/0021-declared-communication",
      "account/0022-application-closed",
    ]);
    expect(await old.database.selectFrom("application").select("id").execute()).toEqual([{ id: site }]);
    expect(await catalog(old.database)).toEqual(await catalog(memory.database));
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual([]);
  } finally {
    await old.close();
  }
});

test("0017: an Application is a sub-Application of one other, one level deep, and goes with either", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  const [site, platform, shop, other] = await Promise.all(
    ["site", "platform", "shop", "other"].map((identifier) =>
      createTestApplication(database, ana.accountId, identifier),
    ),
  );
  await database
    .insertInto("sub_application")
    .values({ application_id: platform!, parent_application_id: site! })
    .execute();
  // Exactly one parent.
  expect(
    await failure(() =>
      database
        .insertInto("sub_application")
        .values({ application_id: platform!, parent_application_id: shop! })
        .execute(),
    ),
  ).toBe("sub_application_key");
  // Never its own.
  expect(
    await failure(() =>
      database.insertInto("sub_application").values({ application_id: shop!, parent_application_id: shop! }).execute(),
    ),
  ).toBe("sub_application_other");
  // One level: a sub-Application has none of its own, and a parent is no sub-Application.
  expect(
    await failure(() =>
      database
        .insertInto("sub_application")
        .values({ application_id: shop!, parent_application_id: platform! })
        .execute(),
    ),
  ).toMatch(/^23514: an application is a sub-application of an application that is none/);
  expect(
    await failure(() =>
      database.insertInto("sub_application").values({ application_id: site!, parent_application_id: other! }).execute(),
    ),
  ).toMatch(/^23514: an application is a sub-application of an application that is none/);
  // Audited, like every table.
  const row = await database
    .selectFrom("sub_application")
    .select(["created_at", "created_by", "last_updated_at", "last_updated_by"])
    .executeTakeFirstOrThrow();
  expect(row).toEqual({ created_at: expect.any(Date), created_by: null, last_updated_at: null, last_updated_by: null });
  await database.deleteFrom("application").where("id", "=", site!).execute();
  expect(await database.selectFrom("sub_application").select("id").execute()).toEqual([]);
});

test("0017: a Punishment gives Roles of its Application and of its sub-Applications, never another's; the link goes with the sub-Application", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  const [site, platform, shop] = await Promise.all(
    ["site", "platform", "shop"].map((identifier) => createTestApplication(database, ana.accountId, identifier)),
  );
  const role = async (applicationId: string, identifier: string) =>
    (
      await database
        .insertInto("role")
        .values({ application_id: applicationId, identifier })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  const [siteBan, platformBan, shopBan] = [
    await role(site!, "ban"),
    await role(platform!, "platform-ban"),
    await role(shop!, "shop-ban"),
  ];
  const { id: ban } = await database
    .insertInto("punishment")
    .values({ application_id: site!, identifier: "ban" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const link = (roleId: string) =>
    failure(() => database.insertInto("punishment_role").values({ punishment_id: ban, role_id: roleId }).execute());
  expect(await link(siteBan)).toBe("none");
  expect(await link(platformBan)).toMatch(/^23514: a punishment links only roles of its own application/);
  await database
    .insertInto("sub_application")
    .values({ application_id: platform!, parent_application_id: site! })
    .execute();
  expect(await link(platformBan)).toBe("none");
  expect(await link(shopBan)).toMatch(/^23514: a punishment links only roles of its own application/);
  await database
    .updateTable("sub_application")
    .set({ application_id: platform! })
    .where("application_id", "=", platform!)
    .execute();
  expect(await database.selectFrom("punishment_role").select("role_id").orderBy("role_id").execute()).toHaveLength(2);
  await database.deleteFrom("sub_application").execute();
  expect(await database.selectFrom("punishment_role").select("role_id").execute()).toEqual([{ role_id: siteBan }]);
});

/** A database as 0017 left it. */
const before0018 = async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  await migrateProtection(old.database);
  await migrate(old.database, accountMigrations.slice(0, 17), { table: ACCOUNT_MIGRATION_TABLE });
  await sql`set search_path to "account", "public"`.execute(old.database);
  return old;
};

test("0018 makes a Role's identifier unique across every Application, marking each Application's Index Role, its rows kept", async () => {
  const old = await before0018();
  try {
    const rows = async <Row>(query: ReturnType<typeof sql<Row>>) => (await query.execute(old.database)).rows;
    const ana = await createPlainTestAccount(plainly(old.database), "Ana");
    const site = await createTestApplication(old.database, ana.accountId, "site");
    const platform = await createTestApplication(old.database, ana.accountId, "platform");
    const role = async (applicationId: string, identifier: string) =>
      (
        await old.database
          .insertInto("role")
          .values({ application_id: applicationId, identifier })
          .returning("id")
          .executeTakeFirstOrThrow()
      ).id;
    // As the development database stood (2026-12-21): the site's Index and Ban Roles; and a second Application
    // repeating them, which 0017 allowed.
    const [siteIndex, siteBan, staff] = [await role(site, "index"), await role(site, "ban"), await role(site, "Staff")];
    const [platformIndex, platformBan, platformStaff] = [
      await role(platform, "INDEX"),
      await role(platform, "ban"),
      await role(platform, "staff"),
    ];
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual([
      "account/0018-role-identifier-global",
      "account/0019-passkey-and-account-key",
      "account/0020-field-encryption",
      "account/0021-declared-communication",
      "account/0022-application-closed",
    ]);
    // The first Application keeps its identifiers; a later one's repeated identifiers take its own as a prefix.
    const identifiers = await rows(sql<{ id: string; identifier: string }>`select id, identifier from role`);
    expect(Object.fromEntries(identifiers.map(({ id, identifier }) => [id, identifier]))).toEqual({
      [siteIndex]: "index",
      [siteBan]: "ban",
      [staff]: "Staff",
      [platformIndex]: "platform-INDEX",
      [platformBan]: "platform-ban",
      [platformStaff]: "platform-staff",
    });
    // Each Application's Index Role is marked: the one whose identifier was index.
    const marked = await rows(sql<{ role_id: string; application_id: string }>`
      select role_id, application_id from role_index`);
    expect(Object.fromEntries(marked.map(({ role_id, application_id }) => [role_id, application_id]))).toEqual({
      [siteIndex]: site,
      [platformIndex]: platform,
    });
    // Unique without regard to case, whatever the Application.
    expect(await failure(() => role(platform, "STAFF"))).toBe("role_identifier_key");
    expect(await failure(() => role(site, "Platform-Ban"))).toBe("role_identifier_key");
    // One Index Role per Application, of that Application, going with its Role.
    expect(
      await failure(() =>
        old.database.insertInto("role_index").values({ role_id: staff, application_id: site }).execute(),
      ),
    ).toBe("role_index_application_key");
    await old.database.deleteFrom("role").where("id", "=", platformIndex).execute();
    expect(await rows(sql<{ role_id: string }>`select role_id from role_index`)).toEqual([{ role_id: siteIndex }]);
    expect(
      await failure(() =>
        old.database.insertInto("role_index").values({ role_id: staff, application_id: platform }).execute(),
      ),
    ).toBe("role_index_role_fkey");
    // A fresh database ends the same; migrating again changes nothing.
    expect(await catalog(old.database)).toEqual(await catalog(memory.database));
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual([]);
  } finally {
    await old.close();
  }
});

test("0018: a repeated identifier too long for its Application's prefix is cut to the 100 characters an identifier may have", async () => {
  const old = await before0018();
  try {
    const ana = await createPlainTestAccount(plainly(old.database), "Ana");
    const site = await createTestApplication(old.database, ana.accountId, "site");
    const long = await createTestApplication(old.database, ana.accountId, "a".repeat(98));
    for (const applicationId of [site, long])
      await old.database.insertInto("role").values({ application_id: applicationId, identifier: "staff" }).execute();
    await migrateAccountSystem(old.database, { keyring });
    const { rows } = await sql<{ identifier: string }>`
      select identifier from role where application_id = ${long}`.execute(old.database);
    expect(rows).toEqual([{ identifier: `${"a".repeat(98)}-s` }]);
  } finally {
    await old.close();
  }
});

/** A database as 0018 left it. */
const before0019 = async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  await migrateProtection(old.database);
  await migrate(old.database, accountMigrations.slice(0, 18), { table: ACCOUNT_MIGRATION_TABLE });
  await sql`set search_path to "account", "public"`.execute(old.database);
  return old;
};

/** A Device Authentication Method of the account, without its type yet (in the caller's transaction). */
const device = async (database: Kysely<AccountServerDatabase>, accountId: string) => {
  const method = await database
    .insertInto("authentication_method")
    .values({ account_id: accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  const { id } = await database
    .insertInto("device_authentication_method")
    .values({ authentication_method_id: method.id })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { methodId: method.id, deviceId: id };
};

/** A passkey of the account, as one transaction: its method, its Device and the passkey row. */
const passkey = (database: Kysely<AccountServerDatabase>, accountId: string, credential: string) =>
  database.transaction().execute(async (transaction) => {
    const { methodId, deviceId } = await device(transaction, accountId);
    const { id } = await transaction
      .insertInto("passkey")
      .values({
        device_authentication_method_id: deviceId,
        credential_identifier: credential,
        public_key: new Uint8Array([1, 2, 3]),
        sign_count: 0,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { methodId, deviceId, passkeyId: id };
  });

test("a database made fresh ends exactly as one carried over by 0019, its Authenticator Applications kept", async () => {
  const old = await before0019();
  try {
    const ana = await createPlainTestAccount(plainly(old.database), "Ana");
    await old.database.transaction().execute(async (transaction) => {
      const { deviceId } = await device(transaction, ana.accountId);
      await transaction
        .insertInto("authenticator_application")
        .values({ device_authentication_method_id: deviceId, secret_ciphertext: "sealed" })
        .execute();
    });
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual([
      "account/0019-passkey-and-account-key",
      "account/0020-field-encryption",
      "account/0021-declared-communication",
      "account/0022-application-closed",
    ]);
    expect(await old.database.selectFrom("authenticator_application").select("secret_ciphertext").execute()).toEqual([
      { secret_ciphertext: "sealed" },
    ]);
    expect(await catalog(old.database)).toEqual(await catalog(memory.database));
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual([]);
  } finally {
    await old.close();
  }
});

test("0019 refuses a Device Authentication Method that has no type", async () => {
  const old = await before0019();
  try {
    const ana = await createPlainTestAccount(plainly(old.database), "Ana");
    await old.database.transaction().execute((transaction) => device(transaction, ana.accountId));
    expect(await failure(() => migrateAccountSystem(old.database, { keyring }))).toBe(
      "23514: a device authentication method has no single type",
    );
  } finally {
    await old.close();
  }
});

test("0019: a Device is exactly one of an Authenticator Application and a passkey, checked at commit", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  // Without a type.
  expect(
    await failure(() => database.transaction().execute((transaction) => device(transaction, ana.accountId))),
  ).toMatch(/^23514: /);
  // With both.
  expect(
    await failure(() =>
      database.transaction().execute(async (transaction) => {
        const { deviceId } = await device(transaction, ana.accountId);
        await transaction
          .insertInto("authenticator_application")
          .values({ device_authentication_method_id: deviceId, secret_ciphertext: "sealed" })
          .execute();
        await transaction
          .insertInto("passkey")
          .values({
            device_authentication_method_id: deviceId,
            credential_identifier: "both",
            public_key: new Uint8Array([1]),
            sign_count: 0,
          })
          .execute();
      }),
    ),
  ).toMatch(/^23514: /);
  // A passkey alone is one.
  const first = await passkey(database, ana.accountId, "credential-1");
  const row = await database
    .selectFrom("passkey")
    .select(["public_key", "sign_count"])
    .where("id", "=", first.passkeyId)
    .executeTakeFirstOrThrow();
  expect([...row.public_key]).toEqual([1, 2, 3]);
  expect(Number(row.sign_count)).toBe(0);
  // A credential is registered once; a counter never goes below zero.
  expect(await failure(() => passkey(database, ana.accountId, "credential-1"))).toBe(
    "passkey_credential_identifier_key",
  );
  expect(
    await failure(() =>
      database.updateTable("passkey").set({ sign_count: -1 }).where("id", "=", first.passkeyId).execute(),
    ),
  ).toBe("passkey_sign_count_check");
});

test("0019: a passkey goes with its Authentication Method and takes its PRF, transports and wraps with it", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  const bea = await createTestAccount(database, "Bea");
  const one = await passkey(database, ana.accountId, "credential-1");
  const two = await passkey(database, ana.accountId, "credential-2");
  const beas = await passkey(database, bea.accountId, "credential-3");
  for (const { passkeyId } of [one, two]) {
    await database.insertInto("passkey_prf").values({ passkey_id: passkeyId }).execute();
    await database.insertInto("passkey_transport_internal").values({ passkey_id: passkeyId }).execute();
    await database.insertInto("passkey_transport_hybrid").values({ passkey_id: passkeyId }).execute();
  }
  expect(await failure(() => database.insertInto("passkey_prf").values({ passkey_id: one.passkeyId }).execute())).toBe(
    "passkey_prf_passkey_id_key",
  );
  const key = await database
    .insertInto("account_key")
    .values({
      account_id: ana.accountId,
      generation: 1,
      encryption_public_key: "encryption",
      signing_public_key: "signing",
      private_key_ciphertext: "sealed",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  for (const { passkeyId } of [one, two])
    await database
      .insertInto("account_key_passkey_wrap")
      .values({ account_key_id: key.id, passkey_id: passkeyId, salt: "salt", wrapped_key: "wrapped" })
      .execute();
  // One wrap per passkey, and only a passkey of the account the key is.
  expect(
    await failure(() =>
      database
        .insertInto("account_key_passkey_wrap")
        .values({ account_key_id: key.id, passkey_id: one.passkeyId, salt: "salt", wrapped_key: "wrapped" })
        .execute(),
    ),
  ).toBe("account_key_passkey_wrap_passkey_id_key");
  expect(
    await failure(() =>
      database
        .insertInto("account_key_passkey_wrap")
        .values({ account_key_id: key.id, passkey_id: beas.passkeyId, salt: "salt", wrapped_key: "wrapped" })
        .execute(),
    ),
  ).toBe("23514: a passkey wrap is of a passkey of the account key's own account");
  // Deleting the method takes everything of its passkey; deleting the passkey takes its method.
  await database.deleteFrom("authentication_method").where("id", "=", one.methodId).execute();
  await database.deleteFrom("passkey").where("id", "=", two.passkeyId).execute();
  for (const table of [
    "passkey_prf",
    "passkey_transport_internal",
    "passkey_transport_hybrid",
    "account_key_passkey_wrap",
  ] as const)
    expect(await database.selectFrom(table).select("id").execute()).toEqual([]);
  expect(
    await database
      .selectFrom("authentication_method")
      .select("id")
      .where("id", "in", [one.methodId, two.methodId])
      .execute(),
  ).toEqual([]);
  expect(await database.selectFrom("passkey").select("id").execute()).toEqual([{ id: beas.passkeyId }]);
});

test("0019: an account's keys are one record per generation, with at most one recovery wrap, going with the account", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  const record = (generation: number) =>
    database
      .insertInto("account_key")
      .values({
        account_id: ana.accountId,
        generation,
        encryption_public_key: "encryption",
        signing_public_key: "signing",
        private_key_ciphertext: "sealed",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
  const first = await record(1);
  expect(await failure(() => record(1))).toBe("account_key_generation_key");
  expect(await failure(() => record(0))).toBe("account_key_generation_check");
  await record(2);
  await database
    .insertInto("account_key_recovery_wrap")
    .values({ account_key_id: first.id, wrapped_key: "w" })
    .execute();
  expect(
    await failure(() =>
      database.insertInto("account_key_recovery_wrap").values({ account_key_id: first.id, wrapped_key: "w" }).execute(),
    ),
  ).toBe("account_key_recovery_wrap_account_key_id_key");
  await database.deleteFrom("account").where("id", "=", ana.accountId).execute();
  expect(await database.selectFrom("account_key").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("account_key_recovery_wrap").select("id").execute()).toEqual([]);
});

test("0019: an Access has at most one device share and one pair of public keys, going with it", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  const site = await createTestApplication(database, ana.accountId, "site");
  const { id: accessId } = await humanAccess(ana.accountId, site);
  await database.insertInto("access_device_share").values({ access_id: accessId, share_ciphertext: "s" }).execute();
  await database
    .insertInto("access_key")
    .values({ access_id: accessId, encryption_public_key: "e", signing_public_key: "s" })
    .execute();
  expect(
    await failure(() =>
      database.insertInto("access_device_share").values({ access_id: accessId, share_ciphertext: "s" }).execute(),
    ),
  ).toBe("access_device_share_access_id_key");
  expect(
    await failure(() =>
      database
        .insertInto("access_key")
        .values({ access_id: accessId, encryption_public_key: "e", signing_public_key: "s" })
        .execute(),
    ),
  ).toBe("access_key_access_id_key");
  await database.deleteFrom("access").where("id", "=", accessId).execute();
  expect(await database.selectFrom("access_device_share").select("id").execute()).toEqual([]);
  expect(await database.selectFrom("access_key").select("id").execute()).toEqual([]);
});

test("0019: a passkey challenge is stored once by its hash; a registration's names its account, going with it", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  const challenge = (hash: string) =>
    database
      .insertInto("passkey_challenge")
      .values({ challenge_hash: hash, expires_at: new Date(300_000) })
      .returning("id")
      .executeTakeFirstOrThrow();
  const { id } = await challenge("hash");
  expect(await failure(() => challenge("hash"))).toBe("passkey_challenge_challenge_hash_key");
  await database
    .insertInto("passkey_challenge_account")
    .values({ passkey_challenge_id: id, account_id: ana.accountId })
    .execute();
  expect(
    await failure(() =>
      database
        .insertInto("passkey_challenge_account")
        .values({ passkey_challenge_id: id, account_id: ana.accountId })
        .execute(),
    ),
  ).toBe("passkey_challenge_account_passkey_challenge_id_key");
  await database.deleteFrom("account").where("id", "=", ana.accountId).execute();
  expect(await database.selectFrom("passkey_challenge_account").select("id").execute()).toEqual([]);
  await database.deleteFrom("passkey_challenge").where("id", "=", id).execute();
});

test("0021: a Communication is declared by at most one Application, and goes with either", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  const calendar = await createTestApplication(database, ana.accountId, "calendar");
  const credentials = await createTestApplication(database, ana.accountId, "credentials");
  const { id: communicationId } = await database
    .insertInto("communication")
    .values({ identifier: "event-reminder" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const declare = (applicationId: string) =>
    database
      .insertInto("declared_communication")
      .values({ communication_id: communicationId, application_id: applicationId })
      .execute();
  await declare(calendar);
  expect(await failure(() => declare(credentials))).toBe("declared_communication_key");
  expect(
    await database.selectFrom("declared_communication").select(["created_at", "last_updated_at"]).execute(),
  ).toEqual([{ created_at: expect.any(Date), last_updated_at: null }]);
  await database.deleteFrom("application").where("id", "=", calendar).execute();
  expect(await database.selectFrom("declared_communication").select("id").execute()).toEqual([]);
  await declare(credentials);
  await database.deleteFrom("communication").where("id", "=", communicationId).execute();
  expect(await database.selectFrom("declared_communication").select("id").execute()).toEqual([]);
});

test("0021: an Access may be marked as doing no Action at all (an Application's own, from client_credentials), going with it", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  const applicationId = await createTestApplication(database, ana.accountId, "calendar");
  const { accessId } = await createAccess(database, { type: "application", accountId: ana.accountId, applicationId });
  const mark = () => database.insertInto("access_no_action").values({ access_id: accessId }).execute();
  await mark();
  expect(await failure(mark)).toBe("access_no_action_access_id_key");
  await database.deleteFrom("access").where("id", "=", accessId).execute();
  expect(await database.selectFrom("access_no_action").select("id").execute()).toEqual([]);
});

/** A database as 0021 left it. */
const before0022 = async () => {
  const old = await createMemoryDatabase<AccountServerDatabase>();
  await migrateProtection(old.database);
  await migrate(old.database, accountMigrations.slice(0, 21), { table: ACCOUNT_MIGRATION_TABLE, context: { keyring } });
  await sql`set search_path to "account", "public"`.execute(old.database);
  return old;
};

test("a database made fresh ends exactly as one carried over by 0022, its Applications kept; a second migrate applies nothing", async () => {
  const old = await before0022();
  try {
    const ana = await createTestAccount(old.database, "Ana");
    const calendar = await createTestApplication(old.database, ana.accountId, "calendar");
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual(["account/0022-application-closed"]);
    expect(await old.database.selectFrom("application").select("id").execute()).toEqual([{ id: calendar }]);
    expect(await catalog(old.database)).toEqual(await catalog(memory.database));
    expect(await migrateAccountSystem(old.database, { keyring })).toEqual([]);
  } finally {
    await old.close();
  }
});

test("0022: an Application may be marked closed, once, going with it", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  const calendar = await createTestApplication(database, ana.accountId, "calendar");
  const close = () => database.insertInto("application_closed").values({ application_id: calendar }).execute();
  await close();
  expect(await failure(close)).toBe("application_closed_application_id_key");
  expect(await database.selectFrom("application_closed").select(["created_at", "last_updated_at"]).execute()).toEqual([
    { created_at: expect.any(Date), last_updated_at: null },
  ]);
  await database.deleteFrom("application").where("id", "=", calendar).execute();
  expect(await database.selectFrom("application_closed").select("id").execute()).toEqual([]);
});

test("0022: an Application's entry Role is a type of Role, one per Application, of that Application, going with the Role", async () => {
  const { database } = memory;
  const ana = await createTestAccount(database, "Ana");
  const calendar = await createTestApplication(database, ana.accountId, "calendar");
  const credentials = await createTestApplication(database, ana.accountId, "credentials");
  const role = async (applicationId: string, identifier: string) =>
    (
      await database
        .insertInto("role")
        .values({ application_id: applicationId, identifier })
        .returning("id")
        .executeTakeFirstOrThrow()
    ).id;
  const entry = await role(calendar, "calendar-entry");
  const other = await role(calendar, "calendar-other");
  const mark = (roleId: string, applicationId: string) =>
    database.insertInto("role_entry").values({ role_id: roleId, application_id: applicationId }).execute();
  // Another Application's Role can't be its entry Role.
  expect(await failure(() => mark(entry, credentials))).toBe("role_entry_role_fkey");
  await mark(entry, calendar);
  expect(await failure(() => mark(other, calendar))).toBe("role_entry_application_key");
  expect(await database.selectFrom("role_entry").select(["created_at", "last_updated_at"]).execute()).toEqual([
    { created_at: expect.any(Date), last_updated_at: null },
  ]);
  await database.deleteFrom("role").where("id", "=", entry).execute();
  expect(await database.selectFrom("role_entry").select("id").execute()).toEqual([]);
});
