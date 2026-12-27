import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { emailAddressIndex } from "@sharadox/account-web-library/email-address-field";
import { readTestIdentifiers } from "@sharadox/account-web-library/test-stored-value";
import { sql } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createMemoryDatabase } from "@sharadox/database-web-library/memory-database";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import { prepareAccountSystem } from "@sharadox/account-web-library/account-prepare";
import { createApplication } from "@sharadox/account-web-library/application";
import { listRules } from "@sharadox/account-web-library/rule";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import { resetAccountSystem } from "@sharadox/account-web-library/account-system-reset";
import { listAccountRoles } from "@sharadox/account-web-library/role";
import { readEveryPage } from "@sharadox/account-web-library/page";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const owner = { name: "Ana", identifier: "ana", email: "ana@example.com" };
const previewAccounts = [{ name: "Bea", identifier: "bea", email: "bea@example.com" }];
const identifiers = () => readTestIdentifiers(context.server.database);

test("without an owner it changes nothing", async () => {
  expect(await prepareAccountSystem(context.server, { owner: null, rules: [], previewAccounts })).toBeNull();
  expect(await identifiers()).toEqual([]);
});

test("it never migrates: on a database without the tables it fails (migrateAccountSystem runs first, at deploy)", async () => {
  const empty = await createMemoryDatabase<AccountServerDatabase>();
  await expect(
    prepareAccountSystem({ ...context.server, database: empty.database }, { owner, rules: [] }),
  ).rejects.toThrow();
  const { rows } = await sql`select to_regclass('account_migration') as found`.execute(empty.database);
  expect(rows).toEqual([{ found: null }]);
  await empty.close();
});

test("the owner's account, the Application and its public Rules, the same however often it runs", async () => {
  const first = await prepareAccountSystem(context.server, {
    owner,
    rules: [
      { identifier: "spam", punishments: [{ identifier: "ban", seconds: 60 }] },
      { identifier: "rudeness", punishments: [] },
    ],
  });
  expect(first).toEqual({ ownerAccountId: expect.any(String), applicationId: expect.any(String) });
  const again = await prepareAccountSystem(context.server, {
    owner,
    rules: [{ identifier: "spam", punishments: [{ identifier: "ban", seconds: null }] }],
  });
  expect(again).toEqual(first);
  expect(await identifiers()).toEqual(["ana"]);
  expect((await listRules(context.server.database, { applicationId: first!.applicationId })).items).toEqual([
    { id: expect.any(String), identifier: "spam", punishments: [{ identifier: "ban", seconds: null }] },
  ]);
});

test("test accounts for previews only on development branches; production gets only the owner", async () => {
  await prepareAccountSystem(context.server, { owner, rules: [], previewAccounts });
  expect(await identifiers()).toEqual(["ana", "bea"]);
  await prepareAccountSystem(context.server, { owner, rules: [], previewAccounts });
  expect(await identifiers()).toEqual(["ana", "bea"]);
  const production = await createTestServer();
  const server = { ...production.server, application: { identifier: "example", branch: "index" } };
  await prepareAccountSystem(server, { owner, rules: [], previewAccounts });
  expect(await readTestIdentifiers(production.server.database)).toEqual(["ana"]);
  await production.close();
});

test("anything that can't be set up throws", async () => {
  await expect(
    prepareAccountSystem(context.server, { owner: { ...owner, identifier: "-" }, rules: [] }),
  ).rejects.toThrow("the owner's account can't be made");
  await expect(
    prepareAccountSystem(context.server, {
      owner,
      rules: [],
      previewAccounts: [{ name: "", identifier: "zed", email: "zed@example.com" }],
    }),
  ).rejects.toThrow('the preview account "zed" can\'t be made');
  await expect(
    prepareAccountSystem(context.server, { owner, rules: [{ identifier: " spam", punishments: [] }] }),
  ).rejects.toThrow('the Rule " spam" can\'t be defined');
});

test("refuses an Application owned by another account", async () => {
  const bea = await createTestAccount(context.server.database, "bea");
  await createApplication(context.server.database, { ownerAccountId: bea.accountId, identifier: "example" });
  await expect(prepareAccountSystem(context.server, { owner, rules: [] })).rejects.toThrow(
    'the Application "example" has another owner',
  );
});

test("the sub-Applications it hosts the sign-in of, with their preview accounts' Roles: back after a test data reset", async () => {
  const subApplications = [
    {
      identifier: "platform",
      parentIdentifier: "example",
      rolePrefix: "platform",
      actions: [{ identifier: "job", ways: { read: { requiresAuthentication: false } } }],
      roles: [{ identifier: "upholsterer", actions: { job: ["read" as const] } }],
      previewAccounts: [
        { name: "Upholsterer", identifier: "upholsterer", email: "upholsterer@example.com", roles: ["upholsterer"] },
      ],
    },
  ];
  const roles = async () => {
    const { database } = context.server;
    const account = await database
      .selectFrom("account_contact")
      .innerJoin("email", "email.contact_id", "account_contact.contact_id")
      .select("account_contact.account_id")
      .where("email.address_index", "=", await emailAddressIndex(keyring, "upholsterer@example.com"))
      .executeTakeFirstOrThrow();
    return (
      await readEveryPage((page) =>
        listAccountRoles(database, { accountId: account.account_id, includeIndex: true, ...page }),
      )
    ).map(({ applicationIdentifier, roleIdentifier }) => `${applicationIdentifier}.${roleIdentifier}`);
  };
  await prepareAccountSystem(context.server, { owner, rules: [], previewAccounts, subApplications });
  const seeded = ["example.index", "platform.platform-index", "platform.upholsterer"];
  expect(await roles()).toEqual(seeded);
  expect(await resetAccountSystem(context.server)).toMatchObject({ reset: true });
  await prepareAccountSystem(context.server, { owner, rules: [], previewAccounts, subApplications });
  expect(await roles()).toEqual(seeded);
  expect(await identifiers()).toEqual(["ana", "bea", "upholsterer"]);
});

test("a closed sub-Application comes back closed after a test data reset, its entry Role given to the owner and the preview accounts", async () => {
  const subApplications = [
    {
      identifier: "calendar",
      parentIdentifier: "example",
      rolePrefix: "calendar",
      closed: true,
      actions: [{ identifier: "calendar", ways: { read: { requiresAuthentication: false } } }],
      roles: [],
      previewAccounts: [{ name: "Tester", identifier: "tester", email: "tester@example.com", roles: [] }],
    },
  ];
  const state = async () => {
    const { database } = context.server;
    const closed = await database
      .selectFrom("application_closed")
      .innerJoin("application", "application.id", "application_closed.application_id")
      .select("application.identifier")
      .execute();
    const members = await database
      .selectFrom("role_entry")
      .innerJoin("role", "role.id", "role_entry.role_id")
      .innerJoin("account_role", "account_role.role_id", "role.id")
      .select(["role.identifier", "account_role.account_id"])
      .execute();
    return { closed, entry: [...new Set(members.map(({ identifier }) => identifier))], members: members.length };
  };
  await prepareAccountSystem(context.server, { owner, rules: [], previewAccounts, subApplications });
  const seeded = { closed: [{ identifier: "calendar" }], entry: ["calendar-entry"], members: 2 };
  expect(await state()).toEqual(seeded);
  expect(await resetAccountSystem(context.server)).toMatchObject({ reset: true });
  expect(await state()).toEqual({ closed: [], entry: [], members: 0 });
  await prepareAccountSystem(context.server, { owner, rules: [], previewAccounts, subApplications });
  expect(await state()).toEqual(seeded);
});
