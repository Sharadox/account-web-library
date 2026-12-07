import { afterEach, beforeEach, expect, test } from "vitest";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";
import {
  AUTHENTICATION_CODE_COMMUNICATION,
  CONTACT_ADDED_COMMUNICATION,
  PUNISHMENT_ISSUED_COMMUNICATION,
  PUNISHMENT_REVIEW_DECIDED_COMMUNICATION,
  disableCommunication,
  enableCommunication,
  isCommunicationEnabled,
  isCommunicationRequired,
  listCommunicationSettings,
} from "@sharadox/account-web-library/communication-disabled";
import { linkContact } from "@sharadox/account-web-library/contact-link";
import { findOrCreateEmailContact } from "@sharadox/account-web-library/email-contact";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication, joinTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

/** Ana, with a second Email, in an Application of hers. */
async function ana() {
  const { database } = context.server;
  const created = await createTestAccount(database, "ana");
  const work = await findOrCreateEmailContact(database, "ana@work.example");
  await linkContact(database, { accountId: created.accountId, contactId: work.contactId, required: false });
  const applicationId = await createTestApplication(database, created.accountId);
  await joinTestApplication(database, { accountId: created.accountId, applicationId });
  return { accountId: created.accountId, home: created.contactId, work: work.contactId, applicationId };
}

test("an account turns a Communication off in the Application and for each of its Contacts, apart", async () => {
  const { database } = context.server;
  const { accountId, home, work, applicationId } = await ana();
  const identifier = "inactivity-warning";
  const application = { accountId, identifier, type: "application", applicationId } as const;
  const atHome = { accountId, identifier, type: "contact", contactId: home } as const;
  const atWork = { accountId, identifier, type: "contact", contactId: work } as const;
  expect(await isCommunicationEnabled(database, application)).toBe(true);
  expect(await disableCommunication(database, application)).toEqual({ disabled: true });
  expect(await disableCommunication(database, { ...application, identifier: "Inactivity-Warning" })).toEqual({
    disabled: true,
  });
  expect(await disableCommunication(database, atWork)).toEqual({ disabled: true });
  expect(await disableCommunication(database, atWork)).toEqual({ disabled: true });
  expect(await isCommunicationEnabled(database, application)).toBe(false);
  expect(await isCommunicationEnabled(database, atHome)).toBe(true);
  expect(await isCommunicationEnabled(database, atWork)).toBe(false);
  // Each Application apart: off in one, on in another; an Application the account isn't in is refused.
  const blogId = await createTestApplication(database, accountId, "blog");
  expect(await isCommunicationEnabled(database, { ...application, applicationId: blogId })).toBe(false);
  expect(await disableCommunication(database, { ...application, applicationId: blogId })).toEqual({
    disabled: false,
    reason: "application-account",
  });
  expect(await enableCommunication(database, { ...application, applicationId: "junk" })).toEqual({
    enabled: false,
    reason: "application-account",
  });
  await joinTestApplication(database, { accountId, applicationId: blogId });
  expect(await isCommunicationEnabled(database, { ...application, applicationId: blogId })).toBe(true);
  expect(await enableCommunication(database, { ...atWork, identifier: "INACTIVITY-WARNING" })).toEqual({
    enabled: true,
  });
  expect(await isCommunicationEnabled(database, atWork)).toBe(true);
  expect(await enableCommunication(database, application)).toEqual({ enabled: true });
  expect(await isCommunicationEnabled(database, application)).toBe(true);
  // A Communication not seen before becomes a row, on every type.
  expect(await disableCommunication(database, { ...atHome, identifier: "access-created" })).toEqual({ disabled: true });
  expect(await isCommunicationEnabled(database, { ...application, identifier: "access-created" })).toBe(true);
  expect(await isCommunicationEnabled(database, { ...application, identifier: "newsletter" })).toBe(true);
});

test("only another account's Contact is refused; Authentication Codes are never turned off, nor in the bell", async () => {
  const { database } = context.server;
  const { accountId, home, applicationId } = await ana();
  const bea = await createTestAccount(database, "bea");
  expect(AUTHENTICATION_CODE_COMMUNICATION).toBe("authentication-code");
  expect(CONTACT_ADDED_COMMUNICATION).toBe("contact-added");
  expect(PUNISHMENT_ISSUED_COMMUNICATION).toBe("punishment-issued");
  expect(PUNISHMENT_REVIEW_DECIDED_COMMUNICATION).toBe("punishment-review-decided");
  const someone = { accountId, identifier: "inactivity-warning", type: "contact" } as const;
  for (const contactId of [bea.contactId, "not-an-id"]) {
    expect(await disableCommunication(database, { ...someone, contactId })).toEqual({
      disabled: false,
      reason: "contact",
    });
    expect(await enableCommunication(database, { ...someone, contactId })).toEqual({
      enabled: false,
      reason: "contact",
    });
    expect(await isCommunicationEnabled(database, { ...someone, contactId })).toBe(false);
  }
  expect(await isCommunicationRequired(database, "Authentication-Code")).toBe(true);
  expect(await isCommunicationRequired(database, "contact-added")).toBe(false);
  const code = { accountId, identifier: "authentication-code" } as const;
  expect(await disableCommunication(database, { ...code, type: "contact", contactId: home })).toEqual({
    disabled: false,
    reason: "required",
  });
  expect(await isCommunicationEnabled(database, { ...code, type: "contact", contactId: home })).toBe(true);
  // Authentication Codes never go in the bell.
  expect(await disableCommunication(database, { ...code, type: "application", applicationId })).toEqual({
    disabled: false,
    reason: "required",
  });
  expect(await isCommunicationEnabled(database, { ...code, type: "application", applicationId })).toBe(false);
  expect(
    await disableCommunication(database, { accountId, identifier: "Bad Key", type: "application", applicationId }),
  ).toEqual({
    disabled: false,
    reason: "system-identifier-invalid",
  });
  // contact-added can be turned off now.
  expect(
    await disableCommunication(database, { accountId, identifier: "contact-added", type: "contact", contactId: home }),
  ).toEqual({ disabled: true });
});

test("every Communication, required or not, on or off in the Application and for each Contact", async () => {
  const { database } = context.server;
  const { accountId, work, applicationId } = await ana();
  const bea = await createTestAccount(database, "bea");
  await joinTestApplication(database, { accountId: bea.accountId, applicationId });
  await disableCommunication(database, {
    accountId,
    identifier: "inactivity-warning",
    type: "application",
    applicationId,
  });
  await disableCommunication(database, { accountId, identifier: "contact-added", type: "contact", contactId: work });
  await disableCommunication(database, {
    accountId: bea.accountId,
    identifier: "newsletter",
    type: "application",
    applicationId,
  });
  const contacts = (workEnabled: boolean) => [
    { contactId: expect.any(String), address: "ana@example.com", enabled: true },
    { contactId: work, address: "ana@work.example", enabled: workEnabled },
  ];
  expect((await listCommunicationSettings(database, { accountId, applicationId })).items).toEqual([
    { identifier: "authentication-code", required: true, application: null, contacts: contacts(true) },
    { identifier: "contact-added", required: false, application: true, contacts: contacts(false) },
    { identifier: "inactivity-warning", required: false, application: false, contacts: contacts(true) },
    { identifier: "newsletter", required: false, application: true, contacts: contacts(true) },
    { identifier: "punishment-issued", required: false, application: true, contacts: contacts(true) },
    { identifier: "punishment-lifted", required: false, application: true, contacts: contacts(true) },
    { identifier: "punishment-review-decided", required: false, application: true, contacts: contacts(true) },
  ]);
  expect(
    await readPagesOfOne((page) => listCommunicationSettings(database, { accountId, applicationId, ...page })),
  ).toEqual((await listCommunicationSettings(database, { accountId, applicationId })).items);
  // A Communication only in the Application has no Contacts to list, and none gets it.
  await database
    .deleteFrom("communication_communication_type")
    .where("communication_id", "in", (query) =>
      query.selectFrom("communication").select("id").where("identifier", "=", "newsletter"),
    )
    .where("communication_type_id", "in", (query) =>
      query.selectFrom("communication_type").select("id").where("identifier", "=", "contact"),
    )
    .execute();
  expect(
    (await listCommunicationSettings(database, { accountId, applicationId })).items.find(
      ({ identifier }) => identifier === "newsletter",
    ),
  ).toEqual({ identifier: "newsletter", required: false, application: true, contacts: null });
  expect(
    await isCommunicationEnabled(database, { accountId, identifier: "newsletter", type: "contact", contactId: work }),
  ).toBe(false);
});
