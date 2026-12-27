import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import { setAccountLanguage } from "@sharadox/account-web-library/account-language";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import {
  communicate,
  countUnreadApplicationCommunications,
  createApplicationCommunication,
  deleteApplicationCommunication,
  listApplicationCommunications,
  markApplicationCommunicationRead,
} from "@sharadox/account-web-library/communication";
import { disableCommunication } from "@sharadox/account-web-library/communication-disabled";
import { disableCommunicationFromLink } from "@sharadox/account-web-library/communication-disable-link";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication, joinTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import { setUpSubApplication } from "@sharadox/account-web-library/sub-application-set-up";
import { declaredCommunicationContent } from "@sharadox/account-web-library/declared-communication";
import { TEST_EVENT_REMINDER } from "@sharadox/account-web-library/test-communication";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("the bell's Communications are unread, then read, then really deleted; newest first", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const applicationId = await createTestApplication(database, accountId);
  // Only in an Application the account has an Application Account in.
  expect(
    await createApplicationCommunication(database, { accountId, applicationId, identifier: "contact-added" }),
  ).toEqual({ created: false, reason: "application-account" });
  await joinTestApplication(database, { accountId, applicationId });
  const first = await createApplicationCommunication(database, {
    accountId,
    applicationId,
    identifier: "contact-added",
    now: 1_000,
  });
  const second = await createApplicationCommunication(database, {
    accountId,
    applicationId,
    identifier: "punishment-issued",
    now: 2_000,
  });
  if (!first.created || !second.created) throw new Error("not created");
  expect((await listApplicationCommunications(database, { accountId, applicationId })).items).toEqual([
    {
      id: second.applicationCommunicationId,
      applicationIdentifier: "example",
      identifier: "punishment-issued",
      createdAt: new Date(2_000),
      readAt: null,
    },
    {
      id: first.applicationCommunicationId,
      applicationIdentifier: "example",
      identifier: "contact-added",
      createdAt: new Date(1_000),
      readAt: null,
    },
  ]);
  expect(
    await readPagesOfOne((page) => listApplicationCommunications(database, { accountId, applicationId, ...page })),
  ).toEqual((await listApplicationCommunications(database, { accountId, applicationId })).items);
  const entry = { accountId, applicationCommunicationId: first.applicationCommunicationId };
  expect(await countUnreadApplicationCommunications(database, { accountId, applicationId })).toBe(2);
  expect(await markApplicationCommunicationRead(database, { ...entry, now: 3_000 })).toEqual({ read: true });
  expect(await markApplicationCommunicationRead(database, { ...entry, now: 4_000 })).toEqual({ read: true });
  expect(await countUnreadApplicationCommunications(database, { accountId, applicationId })).toBe(1);
  expect((await listApplicationCommunications(database, { accountId, applicationId })).items[1]!.readAt).toEqual(
    new Date(3_000),
  );
  expect(await deleteApplicationCommunication(database, entry)).toEqual({ deleted: true });
  expect(await database.selectFrom("application_communication_read").selectAll().execute()).toEqual([]);
  expect(
    (await listApplicationCommunications(database, { accountId, applicationId })).items.map(
      ({ identifier }) => identifier,
    ),
  ).toEqual(["punishment-issued"]);
  expect(
    (await createApplicationCommunication(database, { accountId, applicationId, identifier: "welcome" })).created,
  ).toBe(true);
  expect(
    await database.selectFrom("communication").select("identifier").where("identifier", "=", "welcome").execute(),
  ).toHaveLength(1);
});

test("only the account's own; none when turned off in the Application or never sent there; identifiers checked", async () => {
  const { database } = context.server;
  const ana = await createTestAccount(database, "ana");
  const bea = await createTestAccount(database, "bea");
  const applicationId = await createTestApplication(database, ana.accountId);
  await joinTestApplication(database, { accountId: ana.accountId, applicationId });
  const made = await createApplicationCommunication(database, {
    accountId: ana.accountId,
    applicationId,
    identifier: "contact-added",
  });
  if (!made.created) throw new Error(made.reason);
  for (const applicationCommunicationId of [made.applicationCommunicationId, "junk"]) {
    const other = { accountId: bea.accountId, applicationCommunicationId };
    expect(await markApplicationCommunicationRead(database, other)).toEqual({ read: false, reason: "none" });
    expect(await deleteApplicationCommunication(database, other)).toEqual({ deleted: false, reason: "none" });
  }
  await disableCommunication(database, {
    accountId: ana.accountId,
    identifier: "access-created",
    type: "application",
    applicationId,
  });
  expect(
    await createApplicationCommunication(database, {
      accountId: ana.accountId,
      applicationId,
      identifier: "access-created",
    }),
  ).toEqual({ created: false, reason: "disabled" });
  expect(
    await createApplicationCommunication(database, {
      accountId: ana.accountId,
      applicationId,
      identifier: "authentication-code",
    }),
  ).toEqual({ created: false, reason: "disabled" });
  expect(
    await createApplicationCommunication(database, { accountId: ana.accountId, applicationId, identifier: "No" }),
  ).toEqual({
    created: false,
    reason: "system-identifier-invalid",
  });
});

test("a Communication goes in the bell and to each Contact that has it on, in the account's language, each Email with its own link", async () => {
  const { server } = context;
  const { database } = server;
  const { applicationId } = await setUpAccountApplication(
    { ...server, application: { ...server.application, languages: ["pt"] } },
    { ownerAccountId: (await createTestAccount(database, "owner")).accountId },
  );
  const { accountId, contactId } = await createTestAccount(database, "ana", { applicationIdentifier: "example" });
  const work = await findOrCreateEmailContact(database, keyring, "ana@work.example");
  await linkContact(database, { accountId, contactId: work.contactId });
  const other = await findOrCreateEmailContact(database, keyring, "ana@other.example");
  await linkContact(database, { accountId, contactId: other.contactId });
  await setAccountLanguage(server, { accountId, language: "pt" });
  await disableCommunication(database, {
    accountId,
    identifier: "inactivity-warning",
    type: "contact",
    contactId: other.contactId,
  });
  const content = { type: "inactivity-warning", monthsLeft: 3, deletionOn: "2027-03-01" } as const;
  expect(await communicate(server, { accountId, content, now: 5_000 })).toEqual({ application: true, contacts: 2 });
  expect(context.communications.map(({ address, language, content: sent }) => ({ address, language, sent }))).toEqual([
    { address: "ana@example.com", language: "pt", sent: content },
    { address: "ana@work.example", language: "pt", sent: content },
  ]);
  expect((await listApplicationCommunications(database, { accountId, applicationId })).items).toEqual([
    expect.objectContaining({ identifier: "inactivity-warning", createdAt: new Date(5_000) }),
  ]);
  // Each Email's link turns it off for that Contact only.
  const ticket = context.communications[0]!.disablingTicket!;
  expect(await disableCommunicationFromLink(server, { ticket, now: 5_000 })).toEqual({
    disabled: true,
    identifier: "inactivity-warning",
  });
  context.communications.length = 0;
  await disableCommunication(database, {
    accountId,
    identifier: "inactivity-warning",
    type: "application",
    applicationId,
  });
  expect(await communicate(server, { accountId, content })).toEqual({ application: false, contacts: 1 });
  expect(context.communications.map(({ address }) => address)).toEqual(["ana@work.example"]);
  // Some Contacts can be left out (the one just added is told by its own code).
  context.communications.length = 0;
  expect(
    await communicate(server, {
      accountId,
      content: { type: "contact-added", address: "ana@other.example" },
      exceptContactIds: [other.contactId, contactId],
    }),
  ).toEqual({ application: true, contacts: 1 });
  expect(context.communications.map(({ address }) => address)).toEqual(["ana@work.example"]);
  expect(context.communications[0]!.disablingTicket).toEqual(expect.any(String));
  // A required Communication has no link to turn it off.
  await database
    .insertInto("required_communication")
    .values({
      communication_id: database.selectFrom("communication").select("id").where("identifier", "=", "contact-added"),
    })
    .execute();
  context.communications.length = 0;
  await communicate(server, { accountId, content: { type: "contact-added", address: "x@example.com" } });
  expect(context.communications.map(({ disablingTicket }) => disablingTicket)).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});

test("no bell before the server's Application is set up, nor for an account without an Application Account in it", async () => {
  const { server } = context;
  const { accountId } = await createTestAccount(server.database, "ana");
  const content = { type: "contact-added", address: "x@example.com" } as const;
  expect(await communicate(server, { accountId, content })).toEqual({ application: false, contacts: 1 });
  const bea = await createTestAccount(server.database, "bea");
  await setUpAccountApplication(server, { ownerAccountId: bea.accountId });
  await server.database.deleteFrom("application_account").where("account_id", "=", accountId).execute();
  expect(await communicate(server, { accountId, content })).toEqual({ application: false, contacts: 1 });
});

test("the bell comes first, so it shows a Communication without waiting on the Emails; a failed sending takes it back", async () => {
  const { server } = context;
  const { database } = server;
  const owner = await createTestAccount(database, "owner");
  const down = async () => {
    throw new Error("the email service is down");
  };
  const content = { type: "contact-added", address: "x@example.com" } as const;
  // Before the server's Application is set up there is no bell to take back.
  await expect(
    communicate(
      { ...server, emailChannel: { ...server.emailChannel, communicate: down } },
      {
        accountId: owner.accountId,
        content,
      },
    ),
  ).rejects.toThrow("the email service is down");
  const { applicationId } = await setUpAccountApplication(server, { ownerAccountId: owner.accountId });
  const { accountId } = await createTestAccount(database, "ana", { applicationIdentifier: "example" });
  const inBell: number[] = [];
  const failing = {
    ...server,
    emailChannel: {
      ...server.emailChannel,
      communicate: async () => {
        inBell.push((await listApplicationCommunications(database, { accountId, applicationId })).items.length);
        await down();
      },
    },
  };
  await expect(communicate(failing, { accountId, content })).rejects.toThrow("the email service is down");
  expect(inBell).toEqual([1]);
  // Sending again puts it back: one entry, not one per try.
  expect((await listApplicationCommunications(database, { accountId, applicationId })).items).toEqual([]);
});

test("one bell for an Application and its sub-Applications: each lists and counts the Communications of all of them, each with its Application, never another's", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const [site, platform, shop] = await Promise.all(
    ["site", "platform", "shop"].map((identifier) => createTestApplication(database, accountId, identifier)),
  );
  await database
    .insertInto("sub_application")
    .values({ application_id: platform!, parent_application_id: site! })
    .execute();
  for (const applicationId of [site!, platform!, shop!])
    await joinTestApplication(database, { accountId, applicationId });
  await createApplicationCommunication(database, {
    accountId,
    applicationId: site!,
    identifier: "contact-added",
    now: 1_000,
  });
  await createApplicationCommunication(database, {
    accountId,
    applicationId: platform!,
    identifier: "job-ready",
    now: 2_000,
  });
  await createApplicationCommunication(database, {
    accountId,
    applicationId: shop!,
    identifier: "order-sent",
    now: 3_000,
  });
  const bell = async (applicationId: string) =>
    (await listApplicationCommunications(database, { accountId, applicationId })).items.map(
      ({ applicationIdentifier, identifier }) => `${applicationIdentifier}.${identifier}`,
    );
  for (const applicationId of [site!, platform!]) {
    expect(await bell(applicationId)).toEqual(["platform.job-ready", "site.contact-added"]);
    expect(await countUnreadApplicationCommunications(database, { accountId, applicationId })).toBe(2);
  }
  expect(await bell(shop!)).toEqual(["shop.order-sent"]);
  expect(await countUnreadApplicationCommunications(database, { accountId, applicationId: shop! })).toBe(1);
});

test("a declared Communication goes in the bell of the Application sending it and to the Emails, worded in the account's language", async () => {
  const { server } = context;
  const { database } = server;
  await setUpAccountApplication(
    { ...server, application: { ...server.application, languages: ["pt"] } },
    { ownerAccountId: (await createTestAccount(database, "owner")).accountId },
  );
  const { applicationId: calendarId } = await setUpSubApplication(server, {
    identifier: "calendar",
    parentIdentifier: "example",
    rolePrefix: "calendar",
    actions: [],
    roles: [],
    communications: [TEST_EVENT_REMINDER],
  });
  const { accountId } = await createTestAccount(database, "ana", { applicationIdentifier: "example" });
  await joinTestApplication(database, { accountId, applicationId: calendarId });
  await setAccountLanguage(server, { accountId, language: "pt" });
  const values = {
    startsAt: "2027-01-04T14:00:00Z",
    timeZone: "UTC",
    allDay: false,
    address: "https://calendar.example.com/pt/calendar/day",
  };
  const content = declaredCommunicationContent(TEST_EVENT_REMINDER, values);
  expect(await communicate(server, { accountId, content, applicationIdentifier: "calendar", now: 5_000 })).toEqual({
    application: true,
    contacts: 1,
  });
  expect((await listApplicationCommunications(database, { accountId, applicationId: calendarId })).items).toEqual([
    expect.objectContaining({ identifier: "event-reminder", applicationIdentifier: "calendar" }),
  ]);
  const [delivery] = context.communications;
  expect(delivery!.language).toBe("pt");
  expect(delivery!.disablingTicket).toEqual(expect.any(String));
  expect((delivery!.content as typeof content).message(delivery!.language).subject).toBe("Tem um Evento às 14:00");
});
