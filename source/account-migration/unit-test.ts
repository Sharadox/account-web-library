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
  expect(accountMigrations.map(({ name }) => name)).toEqual(["0001-account-model", "0002-punishment-and-identifier"]);
  const tables = await sql<{
    name: string;
  }>`select table_name as name from information_schema.tables where table_schema = 'public' order by 1`.execute(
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
    "inactivity_warning",
    "notification",
    "notification_read",
    "protection_migration",
    "punishment",
    "punishment_contact",
    "punishment_identifier",
    "punishment_review",
    "punishment_review_decision",
    "punishment_type",
    "rate_limit_bucket",
    "rule",
    "rule_punishment",
    "spending_cap_usage",
    "used_challenge",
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
    .values({ punishment_review_id: second.id, outcome: "upheld" })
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
    await failure(() =>
      memory.database.insertInto("notification").values({ account_id: ana.accountId, identifier: "Hello" }).execute(),
    ),
  ).toBe("notification_identifier_check");
  expect(
    await failure(() => memory.database.insertInto("punishment_type").values({ identifier: "Ban" }).execute()),
  ).toBe("punishment_type_identifier_check");
  expect(
    await failure(() => memory.database.insertInto("punishment_type").values({ identifier: "ban" }).execute()),
  ).toBe("punishment_type_identifier_key");
  await memory.database
    .insertInto("communication_disabled")
    .values({ account_id: ana.accountId, identifier: "contact-added" })
    .execute();
  expect(
    await failure(() =>
      memory.database
        .insertInto("communication_disabled")
        .values({ account_id: ana.accountId, identifier: "contact-added" })
        .execute(),
    ),
  ).toBe("communication_disabled_identifier_key");
  expect(
    await failure(() =>
      memory.database
        .insertInto("communication_disabled")
        .values({ account_id: ana.accountId, identifier: "authentication-code" })
        .execute(),
    ),
  ).toBe("communication_disabled_identifier_check");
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
  await memory.database
    .insertInto("inactivity_warning")
    .values({ account_id: ana.accountId, months_left: 6 })
    .execute();
  expect(
    await failure(() =>
      memory.database.insertInto("inactivity_warning").values({ account_id: ana.accountId, months_left: 6 }).execute(),
    ),
  ).toBe("inactivity_warning_account_id_months_left_key");
  expect(
    await failure(() =>
      memory.database
        .insertInto("inactivity_warning")
        .values({ account_id: ana.accountId, months_left: 2 as 1 })
        .execute(),
    ),
  ).toBe("inactivity_warning_months_left_check");
  await memory.database.deleteFrom("account").execute();
  expect(await memory.database.selectFrom("inactivity_warning").selectAll().execute()).toEqual([]);
  expect(await memory.database.selectFrom("account_activity").selectAll().execute()).toEqual([]);
});

test("an avatar's file and account can't go before the avatar row; files keep their application and branch", async () => {
  const ana = await account("ana");
  const applicationId = await application(ana.accountId);
  const values = {
    application_id: applicationId,
    branch: "feature.development",
    area: "account",
    thing: "avatar",
    extension: "png",
    content_type: "image/png",
    byte_size: 10,
  };
  expect(
    await failure(() =>
      memory.database
        .insertInto("file")
        .values({ ...values, branch: "Index" })
        .execute(),
    ),
  ).toBe("file_branch_check");
  expect(
    await failure(() =>
      memory.database
        .insertInto("file")
        .values({ ...values, branch: "a..b" })
        .execute(),
    ),
  ).toBe("file_branch_check");
  expect(
    await failure(() =>
      memory.database
        .insertInto("file")
        .values({ ...values, area: "account/avatar" })
        .execute(),
    ),
  ).toBe("file_area_check");
  expect(
    await failure(() =>
      memory.database
        .insertInto("file")
        .values({ ...values, thing: "Avatar" })
        .execute(),
    ),
  ).toBe("file_thing_check");
  const file = await memory.database.insertInto("file").values(values).returning("id").executeTakeFirstOrThrow();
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

    expect(await migrateAccount(old.database)).toEqual(["0002-punishment-and-identifier"]);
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
    expect(await database.selectFrom("punishment_review_decision").select("outcome").execute()).toEqual([
      { outcome: "upheld" },
    ]);
    expect(await database.selectFrom("access").select(["id", "application_id"]).execute()).toEqual([
      { id: bound.id, application_id: applicationId },
    ]);
    expect(await database.selectFrom("file").select(["branch", "area", "thing"]).execute()).toEqual([
      { branch: "development", area: "account", thing: "avatar" },
    ]);
    expect(await database.selectFrom("notification").select("identifier").execute()).toEqual([
      { identifier: "contact-added" },
    ]);
    expect(await database.selectFrom("communication_disabled").select("identifier").execute()).toEqual([
      { identifier: "contact-added" },
    ]);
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
