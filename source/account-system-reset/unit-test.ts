import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { identifierValueIndex } from "@sharadox/account-web-library/identifier-value-field";
import { readTestNames } from "@sharadox/account-web-library/test-stored-value";
import { sql } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";
import { prepareAccountSystem } from "@sharadox/account-web-library/account-prepare";
import { KEPT_TABLES, resetAccountSystem } from "@sharadox/account-web-library/account-system-reset";
import { setAvatar } from "@sharadox/account-web-library/avatar-set";
import { issuePunishment } from "@sharadox/account-web-library/punishment-issue";
import { listRules } from "@sharadox/account-web-library/rule";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestImage } from "@sharadox/account-web-library/test-image";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const png = await createTestImage("png");
const owner = { name: "Ana", identifier: "ana", email: "ana@example.com" };
const previewAccounts = [{ name: "Bea", identifier: "bea", email: "bea@example.com" }];
const rules = [{ identifier: "spam", punishments: [{ identifier: "ban", seconds: 60 }] }];

/** Every table of the schema `account` and how many rows it holds. */
async function counts(database = context.server.database): Promise<Record<string, number>> {
  const tables = await sql<{ name: string }>`
    select table_name as name from information_schema.tables
    where table_schema = 'account' and table_type = 'BASE TABLE' order by table_name`.execute(database);
  const counted: Record<string, number> = {};
  for (const { name } of tables.rows) {
    const { rows } = await sql<{ count: number }>`select count(*)::int as count from ${sql.table(name)}`.execute(
      database,
    );
    counted[name] = rows[0]!.count;
  }
  return counted;
}

test("only the tables kept hold rows on a database just migrated (a migration that adds defaults adds its table)", async () => {
  const memory = await createTestAccountDatabase();
  const holding = Object.entries(await counts(memory.database))
    .filter(([, count]) => count > 0)
    .map(([name]) => name);
  // The spending caps' counts stay too, though no migration writes them.
  expect(holding.sort()).toEqual(KEPT_TABLES.filter((name) => name !== "spending_cap_usage").sort());
  await memory.close();
});

test("everything goes (accounts, Applications, Punishments, files and their objects) but the migrations' defaults, then it prepares again", async () => {
  const before = await counts();
  const prepared = (await prepareAccountSystem(context.server, { owner, rules, previewAccounts }))!;
  const bea = await context.server.database
    .selectFrom("account_identifier")
    .innerJoin("identifier", "identifier.id", "account_identifier.identifier_id")
    .select("account_identifier.account_id as id")
    .where("identifier.value_index", "=", await identifierValueIndex(keyring, "bea"))
    .executeTakeFirstOrThrow();
  await setAvatar(context.server, { accountId: bea.id, bytes: png, contentType: "image/png" });
  const [spam] = (await listRules(context.server.database, { applicationId: prepared.applicationId })).items;
  await issuePunishment(context.server, {
    actorAccountId: prepared.ownerAccountId,
    ruleId: spam!.id,
    accountId: bea.id,
    now: Date.now(),
  });
  // An object with no row left under the branch's account area goes too; another branch's stays, and so does another
  // application's in the same bucket (another area).
  await context.server.fileStorage.put("development/account/avatar/lost.png", png, "image/png");
  await context.server.fileStorage.put("other.development/account/avatar/kept.png", png, "image/png");
  await context.server.fileStorage.put("development/platform/item-photo/kept.jpg", png, "image/jpeg");

  expect(await resetAccountSystem(context.server)).toEqual({ reset: true, files: 1, objects: 1 });
  expect(await counts()).toEqual(before);
  expect([...context.server.fileStorage.objects.keys()].sort()).toEqual([
    "development/platform/item-photo/kept.jpg",
    "other.development/account/avatar/kept.png",
  ]);
  // The same accounts again, made new.
  expect(await prepareAccountSystem(context.server, { owner, rules, previewAccounts })).toEqual({
    ownerAccountId: expect.not.stringMatching(prepared.ownerAccountId),
    applicationId: expect.any(String),
  });
  expect(await readTestNames(context.server.database)).toEqual(["Ana", "Bea"]);
});

test("never on index; and a file whose object won't go keeps every row", async () => {
  const index = { ...context.server, application: { ...context.server.application, branch: "index" } };
  expect(await resetAccountSystem(index)).toEqual({ reset: false, reason: "branch-protected" });
  const prepared = (await prepareAccountSystem(context.server, { owner, rules }))!;
  await setAvatar(context.server, { accountId: prepared.ownerAccountId, bytes: png, contentType: "image/png" });
  const stuck = { ...context.server, fileStorage: { ...context.server.fileStorage, remove: async () => {} } };
  expect(await resetAccountSystem(stuck)).toEqual({ reset: false, reason: "file-storage" });
  expect((await counts()).account).toBe(1);
  // An object under the prefix that won't go.
  await context.server.fileStorage.put("development/account/lost.png", png, "image/png");
  const stubborn = {
    ...context.server,
    fileStorage: {
      ...context.server.fileStorage,
      remove: async (key: string) => (key.endsWith("lost.png") ? undefined : context.server.fileStorage.remove(key)),
    },
  };
  expect(await resetAccountSystem(stubborn)).toEqual({ reset: false, reason: "file-storage" });
  expect((await counts()).account).toBe(1);
});
