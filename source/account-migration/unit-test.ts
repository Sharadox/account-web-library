import { sql } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";
import { uuidVersion7 } from "@sharadox/web-library/identifier/uuid-version-7";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { accountMigrations, migrateAccount } from "@sharadox/account-web-library/account-migration";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

/** A person with one verified email, in one transaction (the contact rule is checked at commit). */
const person = (identifier: string, email = `${identifier.toLowerCase()}@example.com`) =>
  memory.database.transaction().execute(async (transaction) => {
    const id = uuidVersion7();
    await transaction.insertInto("account").values({ id, kind: "person", name: "A Person", owner_id: null }).execute();
    await transaction
      .insertInto("identifier")
      .values({ id: uuidVersion7(), value: identifier, account_id: id })
      .execute();
    await transaction
      .insertInto("contact")
      .values({ id: uuidVersion7(), account_id: id, kind: "email", value: email, verified_at: new Date() })
      .execute();
    return id;
  });

const code = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (error) {
    return (error as { code?: string; constraint?: string }).constraint ?? (error as { code?: string }).code;
  }
  return "none";
};

test("applies once, tracked in its own table, and knows the account application", async () => {
  expect(await migrateAccount(memory.database)).toEqual([]);
  expect(accountMigrations.length).toBeGreaterThan(0);
  const applications = await memory.database.selectFrom("application").select(["id", "key"]).execute();
  expect(applications.map(({ key }) => key)).toEqual(["account"]);
  expect(applications[0]?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  const tables = await sql<{
    name: string;
  }>`select table_name as name from information_schema.tables where table_schema = 'public' order by 1`.execute(
    memory.database,
  );
  expect(tables.rows.map(({ name }) => name)).toEqual([
    "access_token",
    "account",
    "account_migration",
    "account_picture",
    "account_session",
    "agent_key",
    "api_key",
    "appeal",
    "application",
    "audit_event",
    "authorization_code",
    "ban",
    "ban_rule",
    "banned_contact",
    "browser_session",
    "client",
    "client_address",
    "client_grant",
    "code_request",
    "contact",
    "device_code",
    "identifier",
    "inactivity_warning",
    "logout_target",
    "notification",
    "notification_preference",
    "permission",
    "recovery_code",
    "refresh_token",
    "role",
    "role_grant",
    "role_permission",
    "rule",
    "signing_key",
    "totp_credential",
    "used_assertion",
  ]);
});

test("identifiers are unique without regard to case", async () => {
  await person("abc");
  expect(await code(() => person("aBc", "other@example.com"))).toBe("identifier_value_key");
});

test("the database refuses identifiers outside the rules, as a last line behind checkIdentifier", async () => {
  for (const identifier of ["", "a--b", "-a", "a".repeat(51), "luís", "@luis"]) {
    expect(await code(() => person(identifier, "x@example.com"))).toBe("identifier_value_check");
  }
});

test("names have 1 to 50 characters, trimmed, with no control characters", async () => {
  for (const name of ["", " Luis", "a".repeat(51), "Luis\nPires"]) {
    expect(
      await code(() =>
        memory.database
          .insertInto("account")
          .values({ id: uuidVersion7(), kind: "person", name, owner_id: null })
          .execute(),
      ),
    ).toBe("account_name_check");
  }
});

test("every account keeps exactly one identifier, freed when the account goes", async () => {
  const id = await person("keeper");
  expect(await code(() => memory.database.deleteFrom("identifier").where("account_id", "=", id).execute())).toBe(
    "23514",
  );
  expect(
    await code(() =>
      memory.database
        .insertInto("identifier")
        .values({ id: uuidVersion7(), value: "second", account_id: id })
        .execute(),
    ),
  ).toBe("identifier_account_id_key");
  expect(
    await code(() =>
      memory.database
        .insertInto("identifier")
        .values({ id: uuidVersion7(), value: "nobody", account_id: null })
        .execute(),
    ),
  ).toBe("identifier_owner_check");
  await memory.database.deleteFrom("account").where("id", "=", id).execute();
  expect(await code(() => person("keeper"))).toBe("none");
});

test("every foreign key cascades updates and deletes, except where deleting must be refused (or only forgets)", async () => {
  const keys = await sql<{ name: string; update: string; delete: string }>`select conname as name,
      confupdtype as update, confdeltype as delete from pg_constraint where contype = 'f' order by 1`.execute(
    memory.database,
  );
  expect(keys.rows).toEqual([
    { name: "access_token_account_id_fkey", update: "c", delete: "c" },
    { name: "access_token_grant_id_fkey", update: "c", delete: "c" },
    { name: "account_owner_id_fkey", update: "c", delete: "c" },
    { name: "account_picture_account_id_fkey", update: "c", delete: "c" },
    { name: "account_session_account_id_fkey", update: "c", delete: "c" },
    { name: "account_session_browser_session_id_fkey", update: "c", delete: "c" },
    { name: "agent_key_account_id_fkey", update: "c", delete: "c" },
    { name: "api_key_account_id_fkey", update: "c", delete: "c" },
    { name: "appeal_ban_id_fkey", update: "c", delete: "c" },
    { name: "appeal_decided_by_fkey", update: "c", delete: "n" },
    { name: "audit_event_application_id_fkey", update: "c", delete: "r" },
    { name: "authorization_code_grant_id_fkey", update: "c", delete: "c" },
    { name: "ban_account_id_fkey", update: "c", delete: "c" },
    { name: "ban_created_by_fkey", update: "c", delete: "n" },
    { name: "ban_grant_id_fkey", update: "c", delete: "c" },
    { name: "ban_rule_ban_id_fkey", update: "c", delete: "c" },
    { name: "ban_rule_rule_id_fkey", update: "c", delete: "r" },
    { name: "banned_contact_application_id_fkey", update: "c", delete: "c" },
    { name: "client_address_client_id_fkey", update: "c", delete: "c" },
    { name: "client_application_id_fkey", update: "c", delete: "c" },
    { name: "client_grant_account_id_fkey", update: "c", delete: "c" },
    { name: "client_grant_client_id_fkey", update: "c", delete: "c" },
    { name: "code_request_account_id_fkey", update: "c", delete: "c" },
    { name: "contact_account_id_fkey", update: "c", delete: "c" },
    { name: "device_code_client_id_fkey", update: "c", delete: "c" },
    { name: "device_code_grant_id_fkey", update: "c", delete: "c" },
    { name: "identifier_account_id_fkey", update: "c", delete: "c" },
    { name: "inactivity_warning_account_id_fkey", update: "c", delete: "c" },
    { name: "logout_target_client_id_fkey", update: "c", delete: "c" },
    { name: "notification_account_id_fkey", update: "c", delete: "c" },
    { name: "notification_preference_account_id_fkey", update: "c", delete: "c" },
    { name: "permission_application_id_fkey", update: "c", delete: "c" },
    { name: "recovery_code_account_id_fkey", update: "c", delete: "c" },
    { name: "refresh_token_grant_id_fkey", update: "c", delete: "c" },
    { name: "role_application_id_fkey", update: "c", delete: "c" },
    { name: "role_grant_account_id_fkey", update: "c", delete: "c" },
    { name: "role_grant_granted_by_fkey", update: "c", delete: "n" },
    { name: "role_grant_role_id_fkey", update: "c", delete: "c" },
    { name: "role_permission_permission_id_fkey", update: "c", delete: "c" },
    { name: "role_permission_role_id_fkey", update: "c", delete: "c" },
    { name: "rule_application_id_fkey", update: "c", delete: "c" },
    { name: "totp_credential_account_id_fkey", update: "c", delete: "c" },
  ]);
});

test("every table's id is a UUIDv7 primary key", async () => {
  const keys = await sql<{ table: string; key: string; type: string }>`select c.relname as table,
      a.attname as key, format_type(a.atttypid, a.atttypmod) as type
      from pg_index i join pg_class c on c.oid = i.indrelid
      join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
      join pg_namespace n on n.oid = c.relnamespace
      where i.indisprimary and n.nspname = 'public' order by 1`.execute(memory.database);
  expect(keys.rows.every(({ key, type }) => key === "id" && type === "uuid")).toBe(true);
  expect(keys.rows.length).toBe(36);
});

test("ids must be UUID version 7", async () => {
  const id = "4b1f3c1e-5b4c-4d7e-9f2a-1c2b3d4e5f60"; // version 4
  expect(
    await code(() =>
      memory.database.insertInto("account").values({ id, kind: "person", name: "Version 4", owner_id: null }).execute(),
    ),
  ).toBe("account_id_check");
});

test("a person account can't exist without a verified sign-in contact", async () => {
  const alone = () =>
    memory.database
      .insertInto("account")
      .values({ id: uuidVersion7(), kind: "person", name: "Alone", owner_id: null })
      .execute();
  expect(await code(alone)).toBe("23514");
});

test("the last verified sign-in contact can't be removed, unverified, or stop allowing sign-in", async () => {
  const id = await person("luis");
  const contact = memory.database.selectFrom("contact").select("id").where("account_id", "=", id);
  const [{ id: contactId }] = (await contact.execute()) as [{ id: string }];
  expect(await code(() => memory.database.deleteFrom("contact").where("id", "=", contactId).execute())).toBe("23514");
  expect(
    await code(() =>
      memory.database.updateTable("contact").set({ verified_at: null }).where("id", "=", contactId).execute(),
    ),
  ).toBe("23514");
  expect(
    await code(() =>
      memory.database.updateTable("contact").set({ sign_in: false }).where("id", "=", contactId).execute(),
    ),
  ).toBe("23514");
  // With a second verified contact, the first can go.
  await memory.database
    .insertInto("contact")
    .values({ id: uuidVersion7(), account_id: id, kind: "email", value: "second@example.com", verified_at: new Date() })
    .execute();
  expect(await code(() => memory.database.deleteFrom("contact").where("id", "=", contactId).execute())).toBe("none");
});

test("a verified contact belongs to one account only; unverified claims don't block anyone", async () => {
  const first = await person("first", "shared@example.com");
  expect(await code(() => person("second", "shared@example.com"))).toBe("contact_verified");
  const other = await person("other");
  await memory.database
    .insertInto("contact")
    .values({ id: uuidVersion7(), account_id: other, kind: "email", value: "shared@example.com", verified_at: null })
    .execute();
  expect(first).toBeTruthy();
});

test("agents need an owner, people must not have one, and agents go with their owner", async () => {
  const owner = await person("owner");
  const agent = uuidVersion7();
  await memory.database.transaction().execute(async (transaction) => {
    await transaction
      .insertInto("account")
      .values({ id: agent, kind: "agent", name: "Helper", owner_id: owner })
      .execute();
    await transaction
      .insertInto("identifier")
      .values({ id: uuidVersion7(), value: "helper", account_id: agent })
      .execute();
  });
  expect(
    await code(() =>
      memory.database
        .insertInto("account")
        .values({ id: uuidVersion7(), kind: "agent", name: "Orphan", owner_id: null })
        .execute(),
    ),
  ).toBe("account_owner_check");
  await memory.database.deleteFrom("account").where("id", "=", owner).execute();
  expect(await memory.database.selectFrom("account").select("id").execute()).toEqual([]);
  expect(await memory.database.selectFrom("contact").select("id").execute()).toEqual([]);
});

test("audit events can be added and deleted (retention) but never changed", async () => {
  const id = uuidVersion7();
  await memory.database
    .insertInto("audit_event")
    .values({ id, account_id: null, actor_account_id: null, application_id: null, action: "test" })
    .execute();
  expect(
    await code(() => sql`update audit_event set action = 'changed' where id = ${id}`.execute(memory.database)),
  ).toBe("P0001");
  expect(await code(() => memory.database.deleteFrom("audit_event").where("id", "=", id).execute())).toBe("none");
});

test("roles: permissions and roles per application, a deleted role taken from everyone who held it", async () => {
  const [application] = await memory.database.selectFrom("application").select("id").execute();
  const permission = uuidVersion7();
  await memory.database
    .insertInto("permission")
    .values({ id: permission, application_id: application!.id, key: "account.role.assign" })
    .execute();
  expect(
    await code(() =>
      memory.database
        .insertInto("permission")
        .values({ id: uuidVersion7(), application_id: application!.id, key: "Not A Key" })
        .execute(),
    ),
  ).toBe("permission_key_check");
  const role = uuidVersion7();
  await memory.database
    .insertInto("role")
    .values({ id: role, application_id: application!.id, key: "moderator", name: "Moderator" })
    .execute();
  await memory.database
    .insertInto("role_permission")
    .values({ id: uuidVersion7(), role_id: role, permission_id: permission })
    .execute();
  expect(
    await code(() =>
      memory.database
        .insertInto("role")
        .values({ id: uuidVersion7(), application_id: application!.id, key: "moderator", name: "Again" })
        .execute(),
    ),
  ).toBe("role_key");
  expect(
    await code(() =>
      memory.database
        .insertInto("role")
        .values({
          id: uuidVersion7(),
          application_id: null,
          key: "banned",
          name: "Banned",
          exclusive: true,
          is_default: true,
        })
        .execute(),
    ),
  ).toBe("role_default_check");
  const accountId = await person("granted");
  await memory.database
    .insertInto("role_grant")
    .values({ id: uuidVersion7(), account_id: accountId, role_id: role, source: "manual", granted_by: null })
    .execute();
  expect(
    await code(() =>
      memory.database
        .insertInto("role_grant")
        .values({
          id: uuidVersion7(),
          account_id: accountId,
          role_id: role,
          source: "manual",
          starts_at: new Date(10),
          ends_at: new Date(5),
        })
        .execute(),
    ),
  ).toBe("role_grant_check");
  await memory.database.deleteFrom("role").where("id", "=", role).execute();
  expect(await memory.database.selectFrom("role_grant").select("id").execute()).toEqual([]);
});

test("rules and bans: versioned rules, a ban citing the rules it broke, one appeal, and a ledger outliving accounts", async () => {
  const [application] = await memory.database.selectFrom("application").select("id").execute();
  const rule = uuidVersion7();
  await memory.database
    .insertInto("rule")
    .values({
      id: rule,
      application_id: application!.id,
      code: "spam",
      version: 1,
      title: { en: "No spam", pt: "Sem spam" },
      description: { en: "…", pt: "…" },
      schedule: [604_800, "permanent"],
    })
    .execute();
  expect(
    await code(() =>
      memory.database
        .insertInto("rule")
        .values({
          id: uuidVersion7(),
          application_id: application!.id,
          code: "spam",
          version: 1,
          title: {},
          description: {},
          schedule: [1],
        })
        .execute(),
    ),
  ).toBe("rule_version_key");
  const accountId = await person("banned");
  const role = uuidVersion7();
  await memory.database
    .insertInto("role")
    .values({ id: role, application_id: application!.id, key: "banned", name: "Banned", exclusive: true })
    .execute();
  const grant = uuidVersion7();
  await memory.database
    .insertInto("role_grant")
    .values({ id: grant, account_id: accountId, role_id: role, source: "ban" })
    .execute();
  const ban = uuidVersion7();
  await memory.database
    .insertInto("ban")
    .values({ id: ban, grant_id: grant, account_id: accountId, statement: "Posted spam", penalty: "604800" })
    .execute();
  await memory.database.insertInto("ban_rule").values({ id: uuidVersion7(), ban_id: ban, rule_id: rule }).execute();
  expect(await code(() => memory.database.deleteFrom("rule").where("id", "=", rule).execute())).toBe(
    "ban_rule_rule_id_fkey",
  );
  await memory.database
    .insertInto("appeal")
    .values({ id: uuidVersion7(), ban_id: ban, text: "It wasn't me" })
    .execute();
  expect(
    await code(() =>
      memory.database.insertInto("appeal").values({ id: uuidVersion7(), ban_id: ban, text: "Again" }).execute(),
    ),
  ).toBe("appeal_ban_id_key");
  await memory.database
    .insertInto("banned_contact")
    .values({
      id: uuidVersion7(),
      contact_hash: "hash",
      application_id: application!.id,
      ends_at: null,
      rule_codes: ["spam"],
    })
    .execute();
  await memory.database.deleteFrom("account").where("id", "=", accountId).execute();
  expect(await memory.database.selectFrom("ban").select("id").execute()).toEqual([]);
  expect(await memory.database.selectFrom("banned_contact").select("contact_hash").execute()).toEqual([
    { contact_hash: "hash" },
  ]);
});

test("authentication methods: any number of named authenticators, and any contact or authenticator required", async () => {
  const accountId = await person("methods");
  const authenticator = (name: string) =>
    memory.database
      .insertInto("totp_credential")
      .values({ id: uuidVersion7(), account_id: accountId, name, secret_ciphertext: "x" })
      .execute();
  await authenticator("Phone");
  await authenticator("Tablet");
  expect(await code(() => authenticator(""))).toBe("totp_credential_name_check");
  expect(await code(() => authenticator("x".repeat(51)))).toBe("totp_credential_name_check");
  const rows = await memory.database
    .selectFrom("totp_credential")
    .select(["name", "required"])
    .orderBy("name")
    .execute();
  expect(rows).toEqual([
    { name: "Phone", required: false },
    { name: "Tablet", required: false },
  ]);
  const [contact] = await memory.database.selectFrom("contact").select("required").execute();
  expect(contact).toEqual({ required: false });
});

test("a birthday is a day and month, with an optional year, that exist on the calendar", async () => {
  const accountId = await person("birthday");
  const set = (birth: { birth_day: number | null; birth_month: number | null; birth_year?: number | null }) =>
    code(() => memory.database.updateTable("account").set(birth).where("id", "=", accountId).execute());
  expect(await set({ birth_day: 29, birth_month: 2 })).toBe("none");
  expect(await set({ birth_day: 31, birth_month: 12, birth_year: 1990 })).toBe("none");
  expect(await set({ birth_day: null, birth_month: null, birth_year: null })).toBe("none");
  expect(await set({ birth_day: 31, birth_month: 4 })).toBe("account_birth_check");
  expect(await set({ birth_day: 30, birth_month: 2 })).toBe("account_birth_check");
  expect(await set({ birth_day: 29, birth_month: 2, birth_year: 2023 })).toBe("account_birth_check");
  expect(await set({ birth_day: 29, birth_month: 2, birth_year: 2024 })).toBe("none");
  expect(await set({ birth_day: 5, birth_month: null })).toBe("account_birth_check");
  expect(await set({ birth_day: null, birth_month: null, birth_year: 1990 })).toBe("account_birth_check");
  expect(await set({ birth_day: 0, birth_month: 1 })).toBe("account_birth_day_check");
  expect(await set({ birth_day: 1, birth_month: 13 })).toBe("account_birth_month_check");
  expect(await set({ birth_day: 1, birth_month: 1, birth_year: 1800 })).toBe("account_birth_year_check");
});

test("notifications: an inbox per account, and one choice per kind and channel", async () => {
  const accountId = await person("inbox");
  await memory.database
    .insertInto("notification")
    .values({ id: uuidVersion7(), account_id: accountId, kind: "new-sign-in", detail: JSON.stringify({ at: 1 }) })
    .execute();
  const [row] = await memory.database.selectFrom("notification").select(["kind", "detail", "read_at"]).execute();
  expect(row).toEqual({ kind: "new-sign-in", detail: { at: 1 }, read_at: null });
  const choose = (channel: "in-app" | "email") =>
    memory.database
      .insertInto("notification_preference")
      .values({ id: uuidVersion7(), account_id: accountId, kind: "new-sign-in", channel, enabled: false })
      .execute();
  await choose("email");
  await choose("in-app");
  expect(await code(() => choose("email"))).toBe("notification_preference_account_id_kind_channel_key");
  expect(await code(() => choose("pigeon" as "email"))).toBe("notification_preference_channel_check");
  await memory.database.deleteFrom("account").where("id", "=", accountId).execute();
  expect(await memory.database.selectFrom("notification").select("id").execute()).toEqual([]);
  expect(await memory.database.selectFrom("notification_preference").select("id").execute()).toEqual([]);
});

/** A client with one grant from a person. */
const clientGrant = async () => {
  const accountId = await person("granter");
  const clientId = uuidVersion7();
  const grantId = uuidVersion7();
  await memory.database.insertInto("client").values({ id: clientId, key: "platform", name: "Platform" }).execute();
  await memory.database
    .insertInto("client_grant")
    .values({ id: grantId, client_id: clientId, account_id: accountId, scope: ["openid"] })
    .execute();
  return { accountId, clientId, grantId };
};

test("a client's addresses are secure, without a fragment, and local ones only on the device itself", async () => {
  const { clientId } = await clientGrant();
  const add = (value: string) =>
    code(() =>
      memory.database
        .insertInto("client_address")
        .values({ id: uuidVersion7(), client_id: clientId, kind: "redirect", value })
        .execute(),
    );
  for (const value of ["https://platform.example.com/callback", "http://localhost:3220/callback", "http://127.0.0.1/a"])
    expect(await add(value)).toBe("none");
  for (const value of [
    "http://platform.example.com/callback",
    "https://platform.example.com/callback#fragment",
    "http://localhost.example.com/callback",
    "https://user@platform.example.com/callback",
    "https://platform.example.com/*",
    "javascript:alert(1)",
  ])
    expect(await add(value)).toBe("client_address_value_check");
});

test("an API key lasts at most 90 days", async () => {
  const { accountId } = await clientGrant();
  const now = Date.now();
  const add = (days: number) =>
    code(() =>
      memory.database
        .insertInto("api_key")
        .values({
          id: uuidVersion7(),
          account_id: accountId,
          name: "Reports",
          key_hash: `${days}`,
          scope: ["platform.job.read"],
          created_at: new Date(now),
          expires_at: new Date(now + days * 86_400_000),
        })
        .execute(),
    );
  expect(await add(90)).toBe("none");
  expect(await add(91)).toBe("api_key_expiry_check");
  expect(await add(0)).toBe("api_key_expiry_check");
});

test("deleting an account takes its grants, tokens and keys, and keeps who must hear of its sign-out", async () => {
  const { accountId, clientId, grantId } = await clientGrant();
  const at = new Date();
  await memory.database
    .insertInto("access_token")
    .values({
      id: uuidVersion7(),
      grant_id: grantId,
      token_hash: "a",
      scope: ["openid"],
      created_at: at,
      expires_at: at,
    })
    .execute();
  await memory.database
    .insertInto("refresh_token")
    .values({ id: uuidVersion7(), grant_id: grantId, token_hash: "r", created_at: at, expires_at: at })
    .execute();
  await memory.database
    .insertInto("logout_target")
    .values({
      id: uuidVersion7(),
      client_id: clientId,
      account_id: accountId,
      session_id: uuidVersion7(),
      created_at: at,
    })
    .execute();
  await memory.database.deleteFrom("account").where("id", "=", accountId).execute();
  for (const table of ["client_grant", "access_token", "refresh_token"] as const)
    expect(await memory.database.selectFrom(table).select("id").execute()).toEqual([]);
  expect(await memory.database.selectFrom("logout_target").select("account_id").execute()).toEqual([
    { account_id: accountId },
  ]);
});

test("only agents have agent keys", async () => {
  const { accountId } = await clientGrant();
  expect(
    await code(() =>
      memory.database
        .insertInto("agent_key")
        .values({ id: uuidVersion7(), account_id: accountId, name: "Key", public_key: "{}" })
        .execute(),
    ),
  ).toBe("23514");
});
