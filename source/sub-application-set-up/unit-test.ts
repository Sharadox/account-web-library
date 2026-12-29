import { emailAddressIndex } from "@sharadox/account-web-library/email-address-field";
import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { declareCommunication } from "@sharadox/account-web-library/declared-communication";
import { TEST_EVENT_REMINDER } from "@sharadox/account-web-library/test-communication";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { createAccount } from "@sharadox/account-web-library/account-create";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { may } from "@sharadox/account-web-library/authorization-check";
import { addAccountRole, listAccountRoles } from "@sharadox/account-web-library/role";
import { readEveryPage } from "@sharadox/account-web-library/page";
import { setUpSubApplication } from "@sharadox/account-web-library/sub-application-set-up";
import type { SubApplicationSetUp } from "@sharadox/account-web-library/sub-application-set-up/type";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestRule, issueTestPunishment } from "@sharadox/account-web-library/test-rule";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let owner: { accountId: string; contactId: string };
beforeEach(async () => {
  context = await createTestServer();
  owner = await createTestAccount(context.server.database, "owner");
  await setUpAccountApplication(context.server, { ownerAccountId: owner.accountId });
});
afterEach(() => context.close());

const free = { requiresAuthentication: false } as const;

const PLATFORM: SubApplicationSetUp = {
  identifier: "platform",
  parentIdentifier: "example",
  rolePrefix: "platform",
  actions: [
    { identifier: "job", ways: { create: free, read: free, write: free, delete: { requiresAuthentication: true } } },
    { identifier: "own-work", ways: { read: free } },
  ],
  roles: [
    { identifier: "platform-index", actions: { "own-work": ["read"] } },
    { identifier: "upholsterer", actions: { job: ["read", "write"] } },
  ],
  languages: ["pt"],
  previewAccounts: [
    {
      name: "Upholsterer",
      identifier: "upholsterer",
      email: "administration+upholsterer@sharadox.com",
      roles: ["upholsterer"],
    },
  ],
};

/** May the account, signed in on the parent (a `human` Access of `example`), do this way of a platform Action? */
const signedIn = async (accountId: string, actionIdentifier: string, way: "create" | "read" | "write" | "delete") => {
  const { database } = context.server;
  const { id: applicationId } = await database
    .selectFrom("application")
    .select("id")
    .where("identifier", "=", "example")
    .executeTakeFirstOrThrow();
  const { token } = await createAccess(database, {
    type: "human",
    accountId,
    applicationId,
    authenticatedAt: new Date(),
  });
  const access = (await readAccess(database, { applicationIdentifier: "example", token }))!;
  return may(database, { access, applicationIdentifier: "platform", actionIdentifier, way });
};

const rolesOf = async (accountId: string) =>
  (await readEveryPage((page) => listAccountRoles(context.server.database, { accountId, includeIndex: true, ...page })))
    .map(({ applicationIdentifier, roleIdentifier }) => `${applicationIdentifier}.${roleIdentifier}`)
    .sort();

test("sets up a sub-Application owned by its parent's owner: its Actions, Roles, Index and Ban Roles, languages and preview accounts", async () => {
  const { database } = context.server;
  const before = await createTestAccount(database, "before");
  const { applicationId } = await setUpSubApplication(context.server, PLATFORM);
  const application = await database
    .selectFrom("application")
    .innerJoin("sub_application", "sub_application.application_id", "application.id")
    .innerJoin("application as parent", "parent.id", "sub_application.parent_application_id")
    .select(["application.id", "application.owner_account_id", "parent.identifier as parent"])
    .where("application.identifier", "=", "platform")
    .executeTakeFirstOrThrow();
  expect(application).toEqual({ id: applicationId, owner_account_id: owner.accountId, parent: "example" });
  // Every account there was gets the Index Role; the preview account its Roles, and the parent's Index Role.
  expect(await rolesOf(before.accountId)).toEqual(["platform.platform-index"]);
  const { account_id: upholsterer } = await database
    .selectFrom("account_contact")
    .innerJoin("email", "email.contact_id", "account_contact.contact_id")
    .select("account_contact.account_id")
    .where("email.address_index", "=", await emailAddressIndex(keyring, "administration+upholsterer@sharadox.com"))
    .executeTakeFirstOrThrow();
  expect(await rolesOf(upholsterer)).toEqual(["example.index", "platform.platform-index", "platform.upholsterer"]);
  // The Roles permit what they declare, nothing more.
  expect(await signedIn(before.accountId, "own-work", "read")).toEqual({ allowed: true });
  expect(await signedIn(before.accountId, "job", "read")).toEqual({ allowed: false, reason: "authorization" });
  expect(await signedIn(upholsterer, "job", "write")).toEqual({ allowed: true });
  expect(await signedIn(upholsterer, "job", "delete")).toEqual({ allowed: false, reason: "authorization" });
  // Its languages.
  expect(
    (
      await database
        .selectFrom("application_language")
        .innerJoin("language", "language.id", "application_language.language_id")
        .select("language.identifier")
        .where("application_id", "=", applicationId)
        .orderBy("language.identifier")
        .execute()
    ).map(({ identifier }) => identifier),
  ).toEqual(["en", "pt"]);
  // The parent's Ban gives the sub-Application's Ban Role: a banned account can't use it.
  const rule = await createTestRule(database, {
    applicationId: (
      await database
        .selectFrom("application")
        .select("id")
        .where("identifier", "=", "example")
        .executeTakeFirstOrThrow()
    ).id,
    identifier: "spam",
  });
  await issueTestPunishment(database, { rule, contactIds: [before.contactId] });
  expect(await signedIn(before.accountId, "own-work", "read")).toEqual({ allowed: false, reason: "prohibition" });
});

test("running it again changes nothing; a changed declaration changes what it declares and leaves the rest", async () => {
  const { database } = context.server;
  const { applicationId } = await setUpSubApplication(context.server, PLATFORM);
  const count = async () =>
    Promise.all(
      (["action", "role", "account_role", "role_action_read", "role_action_write", "punishment_role"] as const).map(
        async (table) => (await database.selectFrom(table).select("id").execute()).length,
      ),
    );
  const counted = await count();
  expect(await setUpSubApplication(context.server, PLATFORM)).toEqual({ applicationId });
  expect(await count()).toEqual(counted);
  // A Role defined in Account Settings stays; a declared Role's links become what it declares.
  await database.insertInto("role").values({ application_id: applicationId, identifier: "manager" }).execute();
  await setUpSubApplication(context.server, {
    ...PLATFORM,
    actions: [...PLATFORM.actions, { identifier: "stock", ways: { read: free } }],
    roles: [PLATFORM.roles[0]!, { identifier: "upholsterer", actions: { job: ["read"], stock: ["read"] } }],
  });
  const upholsterer = (
    await database
      .selectFrom("account_contact")
      .innerJoin("email", "email.contact_id", "account_contact.contact_id")
      .select("account_contact.account_id")
      .where("email.address_index", "=", await emailAddressIndex(keyring, "administration+upholsterer@sharadox.com"))
      .executeTakeFirstOrThrow()
  ).account_id;
  expect(await signedIn(upholsterer, "job", "write")).toEqual({ allowed: false, reason: "authorization" });
  expect(await signedIn(upholsterer, "stock", "read")).toEqual({ allowed: true });
  expect(
    await database
      .selectFrom("role")
      .select("identifier")
      .where("application_id", "=", applicationId)
      .orderBy("identifier")
      .execute(),
  ).toEqual([
    { identifier: "manager" },
    { identifier: "platform-ban" },
    { identifier: "platform-index" },
    { identifier: "upholsterer" },
  ]);
});

test("preview accounts only off production; an account made later gets the Index Roles of the parent and its sub-Applications", async () => {
  const { database } = context.server;
  await setUpSubApplication(
    { ...context.server, application: { ...context.server.application, branch: "index" } },
    PLATFORM,
  );
  expect(
    await database
      .selectFrom("email")
      .select("id")
      .where("address_index", "=", await emailAddressIndex(keyring, "administration+upholsterer@sharadox.com"))
      .execute(),
  ).toEqual([]);
  // Nothing declared yet but itself.
  expect(
    await setUpSubApplication(context.server, {
      identifier: "empty",
      parentIdentifier: "example",
      rolePrefix: "empty",
      actions: [],
      roles: [],
    }),
  ).toEqual({ applicationId: expect.any(String) });
  const { contactId } = await findOrCreateEmailContact(database, keyring, "later@example.com");
  const later = await createAccount(database, {
    keyring,
    name: "Later",
    identifier: "later",
    contactId,
    applicationIdentifier: "example",
  });
  if (!later.created) throw new Error(later.reason);
  expect(await rolesOf(later.accountId)).toEqual(["empty.empty-index", "example.index", "platform.platform-index"]);
});

test("refuses what it can't set up", async () => {
  const { database } = context.server;
  await expect(setUpSubApplication(context.server, { ...PLATFORM, parentIdentifier: "nowhere" })).rejects.toThrow(
    'the parent Application "nowhere" is not set up',
  );
  await expect(setUpSubApplication(context.server, { ...PLATFORM, languages: ["not a language"] })).rejects.toThrow(
    'the Application "platform" declares "not a language", which isn\'t a BCP 47 language',
  );
  await expect(
    setUpSubApplication(context.server, { ...PLATFORM, roles: [{ identifier: "Platform-Ban", actions: {} }] }),
  ).rejects.toThrow('the Role "Platform-Ban" is set up by itself');
  await expect(
    setUpSubApplication(context.server, { ...PLATFORM, roles: [{ identifier: "PLATFORM-entry", actions: {} }] }),
  ).rejects.toThrow('the Role "PLATFORM-entry" is set up by itself');
  await expect(
    setUpSubApplication(context.server, {
      ...PLATFORM,
      roles: [{ identifier: "staff", actions: { stock: ["read"] } }],
    }),
  ).rejects.toThrow('the Role "staff" permits "stock:read", which isn\'t a declared way of a declared Action');
  await expect(
    setUpSubApplication(context.server, {
      ...PLATFORM,
      roles: [{ identifier: "staff", actions: { job: ["fly" as "read"] } }],
    }),
  ).rejects.toThrow('the Role "staff" permits "job:fly"');
  await expect(
    setUpSubApplication(context.server, {
      ...PLATFORM,
      previewAccounts: [{ name: "Ana", identifier: "ana", email: "ana@example.com", roles: ["unknown"] }],
    }),
  ).rejects.toThrow('the preview account "ana" is given "unknown", which isn\'t a declared Role');
  // Another owner, another parent.
  const other = await createTestAccount(database, "other");
  await database.insertInto("application").values({ identifier: "shop", owner_account_id: other.accountId }).execute();
  await expect(setUpSubApplication(context.server, { ...PLATFORM, identifier: "shop" })).rejects.toThrow(
    'the Application "shop" has another owner',
  );
  await setUpSubApplication(context.server, PLATFORM);
  await database.insertInto("application").values({ identifier: "site", owner_account_id: owner.accountId }).execute();
  await expect(setUpSubApplication(context.server, { ...PLATFORM, parentIdentifier: "site" })).rejects.toThrow(
    'the Application "platform" is a sub-Application of another',
  );
  // A parent without a Ban Punishment: nothing to give the Ban Role.
  await database.insertInto("application").values({ identifier: "bare", owner_account_id: owner.accountId }).execute();
  expect(
    await setUpSubApplication(context.server, {
      ...PLATFORM,
      identifier: "bare-platform",
      parentIdentifier: "bare",
      rolePrefix: "bare-platform",
      roles: [{ identifier: "bare-platform-upholsterer", actions: { job: ["read"] } }],
      previewAccounts: [],
    }),
  ).toEqual({ applicationId: expect.any(String) });
  // Nothing half set up: a refusal leaves no trace of the declaration that failed.
  expect(
    await database
      .selectFrom("email")
      .select("id")
      .where("address_index", "=", await emailAddressIndex(keyring, "ana@example.com"))
      .execute(),
  ).toEqual([]);
});

test("a Role's identifier is unique across every Application: one another Application has is refused, nothing written", async () => {
  const { database } = context.server;
  // The parent's Index Role is `index`: a sub-Application can't have a Role named so.
  await expect(
    setUpSubApplication(context.server, {
      ...PLATFORM,
      roles: [...PLATFORM.roles, { identifier: "INDEX", actions: { job: ["read"] } }],
    }),
  ).rejects.toThrow('the Role identifier "INDEX" is another Application\'s');
  expect(await database.selectFrom("application").select("id").where("identifier", "=", "platform").execute()).toEqual(
    [],
  );
  // Nor an Index or Ban Role another Application's Role has (the Ban Role is made first).
  await setUpSubApplication(context.server, PLATFORM);
  await expect(
    setUpSubApplication(context.server, {
      identifier: "shop",
      parentIdentifier: "example",
      rolePrefix: "platform",
      actions: [],
      roles: [],
    }),
  ).rejects.toThrow('the Role identifier "platform-ban" is another Application\'s');
});

test("a sub-Application set up before Role identifiers were unique everywhere gets its prefixed Index and Ban Roles, the same Roles renamed", async () => {
  const { database } = context.server;
  const LEGACY = { ...PLATFORM, identifier: "lpd-platform" };
  const { applicationId } = await setUpSubApplication(context.server, LEGACY);
  const roles = async () =>
    database
      .selectFrom("role")
      .select(["id", "identifier"])
      .where("application_id", "=", applicationId)
      .orderBy("identifier")
      .execute();
  const before = await roles();
  // As 0018 left a sub-Application whose Index and Ban Roles were `index` and `ban`: its own identifier their prefix.
  for (const [from, to] of [
    ["platform-index", "lpd-platform-index"],
    ["platform-ban", "lpd-platform-ban"],
  ] as const)
    await database.updateTable("role").set({ identifier: to }).where("identifier", "=", from).execute();
  await setUpSubApplication(context.server, LEGACY);
  expect(await roles()).toEqual(before);
  // Or a Ban Role still named `ban` (its parent had none).
  await database.updateTable("role").set({ identifier: "parent-ban" }).where("identifier", "=", "ban").execute();
  await database.updateTable("role").set({ identifier: "ban" }).where("identifier", "=", "platform-ban").execute();
  await setUpSubApplication(context.server, LEGACY);
  expect(await roles()).toEqual(before);
  // A Role of its own named as its Index Role would be is refused.
  await database
    .updateTable("role")
    .set({ identifier: "old-index" })
    .where("identifier", "=", "platform-index")
    .execute();
  await database.insertInto("role").values({ application_id: applicationId, identifier: "platform-index" }).execute();
  await expect(setUpSubApplication(context.server, LEGACY)).rejects.toThrow(
    'the Role identifier "platform-index" is another Role\'s',
  );
});

/** The statements sent to the database while `work` runs, by their text. */
async function recordStatements(work: () => Promise<unknown>): Promise<string[]> {
  const sent: string[] = [];
  let prototype = Object.getPrototypeOf(context.server.database.getExecutor()) as Record<string, unknown> | null;
  while (prototype && !Object.hasOwn(prototype, "executeQuery")) prototype = Object.getPrototypeOf(prototype);
  const original = prototype!.executeQuery as (...input: unknown[]) => unknown;
  prototype!.executeQuery = function (this: unknown, ...input: unknown[]) {
    sent.push((input[0] as { sql: string }).sql);
    return original.apply(this, input);
  };
  try {
    await work();
  } finally {
    prototype!.executeQuery = original;
  }
  return sent;
}

// An application sets itself up each time a server starts: unchanged, that must cost a few reads, not a statement
// per Role, Action and way (the platform's 29 Actions took some 1,400, seconds on every start).
test("set up again unchanged, it only reads, in as many statements however many Actions it declares", async () => {
  const many: SubApplicationSetUp = {
    ...PLATFORM,
    actions: [
      ...PLATFORM.actions,
      ...Array.from({ length: 12 }, (_, index) => ({
        identifier: `thing-${index}`,
        ways: { create: free, read: free, write: { requiresAuthentication: true }, delete: free },
      })),
    ],
    roles: [
      PLATFORM.roles[0]!,
      { identifier: "upholsterer", actions: { job: ["read"], "thing-0": ["read", "write"], "thing-5": ["create"] } },
    ],
  };
  await setUpSubApplication(context.server, PLATFORM);
  const few = await recordStatements(() => setUpSubApplication(context.server, PLATFORM));
  await setUpSubApplication(context.server, many);
  const again = await recordStatements(() => setUpSubApplication(context.server, many));
  // Nothing written to the Actions, their ways or the Roles' links (each a statement per Action, Role and way).
  const writes =
    /^\s*(insert into|update|delete from) "(action|action_\w+|authentication_required_\w+|role_action_\w+)"/i;
  expect(again.filter((text) => writes.test(text))).toEqual([]);
  expect(again.length).toBe(few.length);
  expect(again.length).toBeLessThanOrEqual(40);
});

test("set up again, a way's Authentication requirement and a Role's link become what it declares again", async () => {
  const { database } = context.server;
  const { applicationId } = await setUpSubApplication(context.server, PLATFORM);
  const before = await createTestAccount(database, "before");
  // job:delete required Authentication and job:read didn't: the other way round now, and job has no create.
  await setUpSubApplication(context.server, {
    ...PLATFORM,
    actions: [
      { identifier: "job", ways: { read: { requiresAuthentication: true }, write: free, delete: free } },
      PLATFORM.actions[1]!,
    ],
    roles: [
      { identifier: "platform-index", actions: { "own-work": ["read"], job: ["read", "delete"] } },
      PLATFORM.roles[1]!,
    ],
  });
  // Whether the platform's job requires an Authentication to be read, and to be deleted.
  const required = async () => {
    const job = await database
      .selectFrom("action")
      .select("id")
      .where("application_id", "=", applicationId)
      .where("identifier", "=", "job")
      .executeTakeFirstOrThrow();
    const read = await database
      .selectFrom("authentication_required_action_read")
      .innerJoin("action_read", "action_read.id", "authentication_required_action_read.action_read_id")
      .select("action_read.id")
      .where("action_read.action_id", "=", job.id)
      .execute();
    const deleted = await database
      .selectFrom("authentication_required_action_delete")
      .innerJoin("action_delete", "action_delete.id", "authentication_required_action_delete.action_delete_id")
      .select("action_delete.id")
      .where("action_delete.action_id", "=", job.id)
      .execute();
    return { read: read.length === 1, delete: deleted.length === 1 };
  };
  expect(await required()).toEqual({ read: true, delete: false });
  expect(await signedIn(before.accountId, "job", "delete")).toEqual({ allowed: true });
  // A way it no longer declares is gone, with its Roles' links.
  expect(await signedIn(before.accountId, "job", "create")).toEqual({ allowed: false, reason: "action" });
  // A link someone turned into a Prohibition is the declared Permission again.
  const { id: link } = await database
    .selectFrom("role_action_read")
    .innerJoin("role", "role.id", "role_action_read.role_id")
    .innerJoin("action_read", "action_read.id", "role_action_read.action_read_id")
    .innerJoin("action", "action.id", "action_read.action_id")
    .select("role_action_read.id")
    .where("role.identifier", "=", "platform-index")
    .where("action.identifier", "=", "own-work")
    .where("action.application_id", "=", applicationId)
    .executeTakeFirstOrThrow();
  await database.transaction().execute(async (transaction) => {
    await transaction.deleteFrom("role_action_read_permission").where("role_action_read_id", "=", link).execute();
    await transaction.insertInto("role_action_read_prohibition").values({ role_action_read_id: link }).execute();
  });
  expect(await signedIn(before.accountId, "own-work", "read")).toEqual({ allowed: false, reason: "prohibition" });
  await setUpSubApplication(context.server, PLATFORM);
  expect(await signedIn(before.accountId, "own-work", "read")).toEqual({ allowed: true });
  expect(await required()).toEqual({ read: false, delete: true });
});

test("declares its Communications exactly as declared: each made once, on every type, and the one it alone may send", async () => {
  const { database } = context.server;
  const declared = async () =>
    database
      .selectFrom("declared_communication")
      .innerJoin("communication", "communication.id", "declared_communication.communication_id")
      .innerJoin("application", "application.id", "declared_communication.application_id")
      .select(["communication.identifier", "application.identifier as application"])
      .orderBy("communication.identifier")
      .execute();
  const greeting = declareCommunication({
    identifier: "greeting-sent",
    values: () => z.strictObject({}),
    words: { en: () => ({ subject: "Hello", text: "Hello" }) },
  });
  await setUpSubApplication(context.server, { ...PLATFORM, communications: [TEST_EVENT_REMINDER, greeting] });
  expect(await declared()).toEqual([
    { identifier: "event-reminder", application: "platform" },
    { identifier: "greeting-sent", application: "platform" },
  ]);
  // On every type: the bell and the Emails.
  const { id: reminderId } = await database
    .selectFrom("communication")
    .select("id")
    .where("identifier", "=", "event-reminder")
    .executeTakeFirstOrThrow();
  expect(
    await database
      .selectFrom("communication_application")
      .select("id")
      .where("communication_id", "=", reminderId)
      .execute(),
  ).toHaveLength(1);
  expect(
    await database
      .selectFrom("communication_contact")
      .select("id")
      .where("communication_id", "=", reminderId)
      .execute(),
  ).toHaveLength(1);
  // Again, unchanged: only reads.
  const again = await recordStatements(() =>
    setUpSubApplication(context.server, { ...PLATFORM, communications: [TEST_EVENT_REMINDER, greeting] }),
  );
  expect(
    again.filter((text) => /^\s*(insert into|update|delete from) "(communication|declared_communication)"/i.test(text)),
  ).toEqual([]);
  // One no longer declared can't be sent; its Communication stays (its settings and bell entries with it).
  await setUpSubApplication(context.server, { ...PLATFORM, communications: [TEST_EVENT_REMINDER] });
  expect(await declared()).toEqual([{ identifier: "event-reminder", application: "platform" }]);
  await setUpSubApplication(context.server, PLATFORM);
  expect(await declared()).toEqual([]);
  expect(
    await database.selectFrom("communication").select("identifier").where("identifier", "=", "greeting-sent").execute(),
  ).toEqual([{ identifier: "greeting-sent" }]);
});

test("refuses a Communication another Application declares, the account system's own, or one declared twice, writing nothing", async () => {
  const { database } = context.server;
  await setUpSubApplication(context.server, { ...PLATFORM, communications: [TEST_EVENT_REMINDER] });
  const shop: SubApplicationSetUp = {
    identifier: "shop",
    parentIdentifier: "example",
    rolePrefix: "shop",
    actions: [],
    roles: [],
  };
  await expect(setUpSubApplication(context.server, { ...shop, communications: [TEST_EVENT_REMINDER] })).rejects.toThrow(
    'the Communication "event-reminder" is declared by another Application',
  );
  expect(await database.selectFrom("application").select("id").where("identifier", "=", "shop").execute()).toEqual([]);
  const own = { ...TEST_EVENT_REMINDER, identifier: "contact-added" };
  await expect(setUpSubApplication(context.server, { ...shop, communications: [own] })).rejects.toThrow(
    'the Communication "contact-added" is the account system\'s own',
  );
  await expect(
    setUpSubApplication(context.server, { ...shop, communications: [TEST_EVENT_REMINDER, TEST_EVENT_REMINDER] }),
  ).rejects.toThrow('the Communication "event-reminder" is declared twice');
});

/** The account of a preview account's email. */
const accountOf = async (email: string) =>
  (
    await context.server.database
      .selectFrom("account_contact")
      .innerJoin("email", "email.contact_id", "account_contact.contact_id")
      .select("account_contact.account_id")
      .where("email.address_index", "=", await emailAddressIndex(keyring, email))
      .executeTakeFirstOrThrow()
  ).account_id;

/** The Application's closed row and its entry Role's identifier and members, by account id. */
const closedState = async (applicationId: string) => {
  const { database } = context.server;
  const closed = await database
    .selectFrom("application_closed")
    .select("id")
    .where("application_id", "=", applicationId)
    .execute();
  const entry = await database
    .selectFrom("role_entry")
    .innerJoin("role", "role.id", "role_entry.role_id")
    .select(["role.id", "role.identifier"])
    .where("role_entry.application_id", "=", applicationId)
    .execute();
  const members = await database
    .selectFrom("account_role")
    .select("account_id")
    .where("role_id", "in", [...entry.map(({ id }) => id), "00000000-0000-7000-8000-000000000000"])
    .execute();
  return {
    closed: closed.length === 1,
    entry: entry.map(({ identifier }) => identifier),
    members: members.map(({ account_id }) => account_id).sort(),
  };
};

const CLOSED: SubApplicationSetUp = { ...PLATFORM, closed: true };

test("closed: only its owner, the preview accounts and those let in through the entry Role get in, by any Access", async () => {
  const { database } = context.server;
  const before = await createTestAccount(database, "before");
  const { applicationId } = await setUpSubApplication(context.server, CLOSED);
  const upholsterer = await accountOf("administration+upholsterer@sharadox.com");
  expect(await closedState(applicationId)).toEqual({
    closed: true,
    entry: ["platform-entry"],
    members: [owner.accountId, upholsterer].sort(),
  });
  // An account made later never gets the entry Role by itself.
  const { contactId } = await findOrCreateEmailContact(database, keyring, "later@example.com");
  const later = await createAccount(database, {
    keyring,
    name: "Later",
    identifier: "later",
    contactId,
    applicationIdentifier: "example",
  });
  if (!later.created) throw new Error(later.reason);
  expect(await rolesOf(later.accountId)).not.toContain("platform.platform-entry");
  // A person's sign-in on the parent, an artificial-intelligence or Application Access of the platform: the same.
  const accessIn = async (accountId: string, type: "human" | "artificial-intelligence" | "application") => {
    const application = type === "human" ? "example" : "platform";
    const { id } = await database
      .selectFrom("application")
      .select("id")
      .where("identifier", "=", application)
      .executeTakeFirstOrThrow();
    const { token } = await createAccess(database, { type, accountId, applicationId: id });
    return (await readAccess(database, { applicationIdentifier: application, token }))!;
  };
  const read = { applicationIdentifier: "platform", actionIdentifier: "own-work", way: "read" } as const;
  for (const type of ["human", "artificial-intelligence", "application"] as const) {
    for (const accountId of [owner.accountId, upholsterer])
      expect(await may(database, { access: await accessIn(accountId, type), ...read })).toEqual({ allowed: true });
    for (const accountId of [before.accountId, later.accountId])
      expect(await may(database, { access: await accessIn(accountId, type), ...read })).toEqual({
        allowed: false,
        reason: "closed",
      });
  }
  // The owner lets another account in through the entry Role (role/member/add).
  expect(
    await addAccountRole(database, {
      actorAccountId: owner.accountId,
      applicationId,
      roleIdentifier: "platform-entry",
      accountId: later.accountId,
    }),
  ).toEqual({ added: true });
  expect(await may(database, { access: await accessIn(later.accountId, "human"), ...read })).toEqual({
    allowed: true,
  });
});

test("closed and opened again by its declaration, idempotently: only what differs is written, the entry Role kept", async () => {
  const { database } = context.server;
  const { applicationId } = await setUpSubApplication(context.server, CLOSED);
  const upholsterer = await accountOf("administration+upholsterer@sharadox.com");
  const closed = { closed: true, entry: ["platform-entry"], members: [owner.accountId, upholsterer].sort() };
  const first = await recordStatements(() => setUpSubApplication(context.server, CLOSED));
  const again = await recordStatements(() => setUpSubApplication(context.server, CLOSED));
  expect(again.length).toBe(first.length);
  expect(
    again.filter((text) =>
      /^\s*(insert into "(application_closed|role_entry)"|update "role_entry"|update "role" set "identifier" = \$1 where "id" = \$2$|delete from "(application_closed|role_entry)")/i.test(
        text,
      ),
    ),
  ).toEqual([]);
  expect(await closedState(applicationId)).toEqual(closed);
  // Opened: the closed row goes, the entry Role and its members stay; open and unchanged, nothing more is read.
  const open = await recordStatements(() => setUpSubApplication(context.server, PLATFORM));
  expect(open.filter((text) => /^\s*delete from "application_closed"/i.test(text))).toHaveLength(1);
  expect(await closedState(applicationId)).toEqual({ ...closed, closed: false });
  const unchanged = await recordStatements(() => setUpSubApplication(context.server, PLATFORM));
  expect(unchanged.filter((text) => /^\s*(insert into|update|delete from) "application_closed"/i.test(text))).toEqual(
    [],
  );
  expect(unchanged.length).toBeLessThan(again.length);
  // Closed and unchanged, no member is given the entry Role again: as many account_role writes as open.
  const memberWrites = (texts: string[]) => texts.filter((text) => /^\s*insert into "account_role"/i.test(text)).length;
  expect(memberWrites(again)).toBe(memberWrites(unchanged));
  // Closed again: the same entry Role; a member taken out by hand comes back only if the owner or a preview account.
  await database.deleteFrom("account_role").where("account_id", "=", upholsterer).execute();
  await setUpSubApplication(context.server, CLOSED);
  expect(await closedState(applicationId)).toEqual(closed);
  // An entry Role named otherwise (renamed by hand) is renamed back.
  await database.updateTable("role").set({ identifier: "door" }).where("identifier", "=", "platform-entry").execute();
  await setUpSubApplication(context.server, CLOSED);
  expect(await closedState(applicationId)).toEqual(closed);
});

test("closed on production: no preview accounts, the owner still gets in", async () => {
  const { database } = context.server;
  const { applicationId } = await setUpSubApplication(
    { ...context.server, application: { ...context.server.application, branch: "index" } },
    CLOSED,
  );
  expect(await closedState(applicationId)).toEqual({
    closed: true,
    entry: ["platform-entry"],
    members: [owner.accountId],
  });
  expect(await signedIn(owner.accountId, "own-work", "read")).toEqual({ allowed: true });
  const ana = await createTestAccount(database, "ana");
  expect(await signedIn(ana.accountId, "own-work", "read")).toEqual({ allowed: false, reason: "closed" });
});

test("ban exceptions: a banned account keeps the excepted ways (read and export), and loses every other", async () => {
  const { database } = context.server;
  const banned = await createTestAccount(database, "banned");
  const declaration: SubApplicationSetUp = {
    ...PLATFORM,
    actions: [...PLATFORM.actions, { identifier: "export", ways: { read: free } }],
    roles: [
      { identifier: "platform-index", actions: { "own-work": ["read"], job: ["read", "write"], export: ["read"] } },
    ],
    previewAccounts: [],
    banExceptions: [
      { action: "job", way: "read" },
      { action: "Export", way: "read" },
    ],
  };
  await setUpSubApplication(context.server, declaration);
  const { id: applicationId } = await database
    .selectFrom("application")
    .select("id")
    .where("identifier", "=", "example")
    .executeTakeFirstOrThrow();
  const rule = await createTestRule(database, { applicationId, identifier: "spam" });
  await issueTestPunishment(database, { rule, contactIds: [banned.contactId] });
  expect(await signedIn(banned.accountId, "job", "read")).toEqual({ allowed: true });
  expect(await signedIn(banned.accountId, "export", "read")).toEqual({ allowed: true });
  expect(await signedIn(banned.accountId, "job", "write")).toEqual({ allowed: false, reason: "prohibition" });
  expect(await signedIn(banned.accountId, "own-work", "read")).toEqual({ allowed: false, reason: "prohibition" });
  // An exception taken away prohibits that way again; set up again unchanged, nothing differs.
  await setUpSubApplication(context.server, { ...declaration, banExceptions: [{ action: "export", way: "read" }] });
  expect(await signedIn(banned.accountId, "job", "read")).toEqual({ allowed: false, reason: "prohibition" });
  expect(await signedIn(banned.accountId, "export", "read")).toEqual({ allowed: true });
});

test("refuses a ban exception that isn't a declared way of a declared Action, writing nothing", async () => {
  await expect(
    setUpSubApplication(context.server, { ...PLATFORM, banExceptions: [{ action: "own-work", way: "write" }] }),
  ).rejects.toThrow(`the ban exception "own-work:write" isn't a declared way of a declared Action`);
  expect(
    await context.server.database
      .selectFrom("application")
      .select("id")
      .where("identifier", "=", "platform")
      .executeTakeFirst(),
  ).toBeUndefined();
});

test("return addresses: each missing exact address or branch pattern added, none removed, set up again unchanged", async () => {
  const { database } = context.server;
  const exact = "https://application.example.com/api/sign-in/complete";
  const development = "https://development.application.example.com/api/sign-in/complete";
  const pattern = "https://*.development.application.example.com/api/sign-in/complete";
  const addresses = async (applicationId: string) =>
    (
      await database
        .selectFrom("application_address")
        .select("address")
        .where("application_id", "=", applicationId)
        .orderBy("address")
        .execute()
    ).map(({ address }) => address);
  const { applicationId } = await setUpSubApplication(context.server, {
    ...PLATFORM,
    returnAddresses: [exact, development, pattern],
  });
  expect(await addresses(applicationId)).toEqual([pattern, exact, development].sort());
  await setUpSubApplication(context.server, { ...PLATFORM, returnAddresses: [exact, development, pattern] });
  expect(await addresses(applicationId)).toHaveLength(3);
  // One left out stays; none declared changes nothing.
  await setUpSubApplication(context.server, { ...PLATFORM, returnAddresses: [exact] });
  await setUpSubApplication(context.server, PLATFORM);
  expect(await addresses(applicationId)).toHaveLength(3);
});

test("refuses a return address that isn't one, writing nothing", async () => {
  const { database } = context.server;
  for (const address of [
    "http://application.example.com/back",
    "https://application.example.com/back#x",
    "https://a*.development.application.example.com/back",
    "https://*.application.example.com/back",
  ]) {
    await expect(
      setUpSubApplication(context.server, {
        ...PLATFORM,
        identifier: "addressed",
        rolePrefix: "addressed",
        roles: [],
        previewAccounts: [],
        returnAddresses: ["https://application.example.com/ok", address],
      }),
      address,
    ).rejects.toThrow(`the Application "addressed" declares the return address "${address}", which isn't one`);
  }
  expect(await database.selectFrom("application").select("id").where("identifier", "=", "addressed").execute()).toEqual(
    [],
  );
});

test("set up again without its preview accounts (an application's deploy step after the seed), they and their Roles and entry stay", async () => {
  const { database } = context.server;
  await setUpSubApplication(context.server, { ...PLATFORM, closed: true });
  const preview = await database
    .selectFrom("account_contact")
    .innerJoin("email", "email.contact_id", "account_contact.contact_id")
    .select("account_contact.account_id")
    .where("email.address_index", "=", await emailAddressIndex(keyring, "administration+upholsterer@sharadox.com"))
    .executeTakeFirstOrThrow();
  const before = await rolesOf(preview.account_id);
  expect(before).toEqual(expect.arrayContaining(["platform.upholsterer", "platform.platform-entry"]));
  await setUpSubApplication(context.server, { ...PLATFORM, closed: true, previewAccounts: [] });
  await setUpSubApplication(context.server, { ...PLATFORM, closed: true, previewAccounts: undefined });
  expect(await rolesOf(preview.account_id)).toEqual(before);
  expect(
    await database.selectFrom("account").select("id").where("id", "=", preview.account_id).executeTakeFirst(),
  ).toBeDefined();
});
