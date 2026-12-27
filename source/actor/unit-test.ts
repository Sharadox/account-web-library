import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { encryptAccountName } from "@sharadox/account-web-library/account-name-field";
import { sql, type Generated, type Kysely } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";
import { auditMigration } from "@sharadox/database-web-library/audit-migration";
import { migrate } from "@sharadox/database-web-library/migration";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { asActor, readActor } from "@sharadox/account-web-library/actor";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication, joinTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

const audit = (id: string) =>
  memory.database
    .selectFrom("application")
    .select(["created_at", "created_by", "last_updated_at", "last_updated_by"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

test("rows record when and by which Application Account they were made and last changed", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const hosting = await createTestApplication(memory.database, ana.accountId, "account");
  await joinTestApplication(memory.database, { accountId: ana.accountId, applicationId: hosting });
  const actor = { accountId: ana.accountId, applicationId: hosting };
  // A system job: nobody.
  expect(await audit(hosting)).toEqual({
    created_at: expect.any(Date),
    created_by: null,
    last_updated_at: null,
    last_updated_by: null,
  });
  const { applicationAccountId, shopId } = await asActor(memory.database, actor, async (database, actingId) => {
    expect(await readActor(database)).toBe(actingId);
    const shop = await database
      .insertInto("application")
      .values({ identifier: "shop", owner_account_id: ana.accountId })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { applicationAccountId: actingId, shopId: shop.id };
  });
  expect(await readActor(memory.database)).toBeNull();
  const made = await audit(shopId);
  expect(made).toEqual({
    created_at: made.created_at,
    created_by: applicationAccountId,
    last_updated_at: null,
    last_updated_by: null,
  });
  // A change by nobody: the time moves, the maker stays.
  await memory.database.updateTable("application").set({ identifier: "Shop" }).where("id", "=", shopId).execute();
  const changed = await audit(shopId);
  expect(changed.created_by).toBe(applicationAccountId);
  expect(changed.created_at).toEqual(made.created_at);
  expect(changed.last_updated_by).toBeNull();
  expect(changed.last_updated_at).toEqual(expect.any(Date));
  // An update that changes nothing is no change; a made-up maker or time is not kept.
  await asActor(memory.database, actor, (database) =>
    database
      .updateTable("application")
      .set({ identifier: "Shop", created_at: new Date(0) })
      .where("id", "=", shopId)
      .execute(),
  );
  expect((await audit(shopId)).created_at).toEqual(made.created_at);
  expect((await audit(shopId)).last_updated_by).toBe(applicationAccountId);
  // The Application Account going leaves the rows, nobody named, without counting as a change.
  const before = await audit(shopId);
  await memory.database.deleteFrom("application_account").where("id", "=", applicationAccountId).execute();
  expect(await audit(shopId)).toEqual({ ...before, created_by: null, last_updated_by: null });
});

test("runs inside a transaction already open; an account without an Application Account there can't act", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const hosting = await createTestApplication(memory.database, ana.accountId, "account");
  await expect(
    asActor(memory.database, { accountId: ana.accountId, applicationId: hosting }, async () => "never"),
  ).rejects.toThrow(/no Application Account/);
  await joinTestApplication(memory.database, { accountId: ana.accountId, applicationId: hosting });
  const result = await inTransaction(memory.database, (transaction) =>
    asActor(transaction, { accountId: ana.accountId, applicationId: hosting }, async (database, actingId) => {
      expect(database).toBe(transaction);
      return readActor(database).then((read) => read === actingId);
    }),
  );
  expect(result).toBe(true);
});

test("acts in every schema whose rows name Application Accounts: rows written in two schemas in one transaction record the same actor", async () => {
  const ana = await createTestAccount(memory.database, "ana");
  const hosting = await createTestApplication(memory.database, ana.accountId, "account");
  await joinTestApplication(memory.database, { accountId: ana.accountId, applicationId: hosting });
  // A schema of its own, audited by database-web-library's helpers with their default setting (platform.actor).
  await migrate(
    memory.database,
    [
      {
        name: "0001-platform",
        sql: `create schema platform;
    ${auditMigration({ schema: "platform", actorTable: "account.application_account" })}
    create table platform.job (id uuid primary key default uuidv7(), name text not null);
    select platform.audit_columns('job');
    create schema elsewhere;
    create table elsewhere.note (id uuid primary key default uuidv7(), name text not null);`,
      },
    ],
    { table: "platform_migration" },
  );
  const platform = memory.database.withSchema("platform") as unknown as Kysely<{
    job: { id: Generated<string>; name: string; created_by: Generated<string | null> };
  }>;
  const acting = await asActor(
    memory.database,
    { accountId: ana.accountId, applicationId: hosting },
    async (database, actingId) => {
      await database
        .updateTable("account")
        .set({ name_ciphertext: await encryptAccountName(keyring, "Ana A") })
        .where("id", "=", ana.accountId)
        .execute();
      await (database as unknown as typeof platform)
        .withSchema("platform")
        .insertInto("job")
        .values({ name: "Sofa" })
        .execute();
      await sql`insert into elsewhere.note (name) values ('untouched')`.execute(database);
      const { rows } = await sql<{ platform: string; elsewhere: string | null }>`select
      current_setting('platform.actor', true) as platform, nullif(current_setting('elsewhere.actor', true), '') as elsewhere`.execute(
        database,
      );
      expect(rows).toEqual([{ platform: actingId, elsewhere: null }]);
      return actingId;
    },
  );
  expect(await platform.selectFrom("job").select(["name", "created_by"]).execute()).toEqual([
    { name: "Sofa", created_by: acting },
  ]);
  expect(
    (
      await memory.database
        .selectFrom("account")
        .select("last_updated_by")
        .where("id", "=", ana.accountId)
        .executeTakeFirstOrThrow()
    ).last_updated_by,
  ).toBe(acting);
  // Outside, nobody acts in either.
  await platform.insertInto("job").values({ name: "Chair" }).execute();
  expect(
    (await platform.selectFrom("job").select("created_by").where("name", "=", "Chair").executeTakeFirstOrThrow())
      .created_by,
  ).toBeNull();
});
