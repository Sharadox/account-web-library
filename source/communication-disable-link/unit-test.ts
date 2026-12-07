import { afterEach, beforeEach, expect, test } from "vitest";
import { isCommunicationEnabled } from "@sharadox/account-web-library/communication-disabled";
import {
  COMMUNICATION_DISABLE_PATH,
  communicationDisableLink,
  disableCommunicationFromLink,
  sealCommunicationDisable,
} from "@sharadox/account-web-library/communication-disable-link";
import { sealTicket } from "@sharadox/account-web-library/sealed-ticket";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication, joinTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const DAY = 86_400_000;

test("a link turns one Communication off for its Contact only, without a Sign In, for 60 days, and again changes nothing", async () => {
  const { server } = context;
  const { accountId, contactId } = await createTestAccount(server.database, "ana");
  const applicationId = await createTestApplication(server.database, accountId);
  await joinTestApplication(server.database, { accountId, applicationId });
  const enabled = (identifier: string, type: "application" | "contact") =>
    isCommunicationEnabled(server.database, {
      accountId,
      identifier,
      ...(type === "contact" ? { type, contactId } : { type, applicationId }),
    });
  const ticket = sealCommunicationDisable(server, { accountId, identifier: "inactivity-warning", contactId, now: 0 });
  expect(await disableCommunicationFromLink(server, { ticket, now: 60 * DAY })).toEqual({
    disabled: false,
    reason: "ticket",
  });
  expect(await enabled("inactivity-warning", "contact")).toBe(true);
  expect(await disableCommunicationFromLink(server, { ticket, now: 60 * DAY - 1 })).toEqual({
    disabled: true,
    identifier: "inactivity-warning",
  });
  expect(await disableCommunicationFromLink(server, { ticket, now: 60 * DAY - 1 })).toEqual({
    disabled: true,
    identifier: "inactivity-warning",
  });
  expect(await enabled("inactivity-warning", "contact")).toBe(false);
  // Still in the bell, and the other Communications still come.
  expect(await enabled("inactivity-warning", "application")).toBe(true);
  expect(await enabled("contact-added", "contact")).toBe(true);
});

test("refuses bad tickets, tickets for another purpose, deleted accounts, removed Contacts and Authentication Codes", async () => {
  const { server } = context;
  const { accountId, contactId } = await createTestAccount(server.database, "ana");
  expect(await disableCommunicationFromLink(server, { ticket: "nonsense" })).toEqual({
    disabled: false,
    reason: "ticket",
  });
  const other = sealTicket(
    { accountId, identifier: "inactivity-warning", contactId },
    { secret: server.secret, purpose: "authentication", lifetimeSeconds: 60 },
  );
  expect(await disableCommunicationFromLink(server, { ticket: other })).toEqual({ disabled: false, reason: "ticket" });
  const code = sealCommunicationDisable(server, { accountId, identifier: "authentication-code", contactId });
  expect(await disableCommunicationFromLink(server, { ticket: code })).toEqual({
    disabled: false,
    reason: "required",
  });
  const invalid = sealCommunicationDisable(server, { accountId, identifier: "Not An Identifier", contactId });
  expect(await disableCommunicationFromLink(server, { ticket: invalid })).toEqual({
    disabled: false,
    reason: "system-identifier-invalid",
  });
  const gone = sealCommunicationDisable(server, {
    accountId: "01900000-0000-7000-8000-000000000000",
    identifier: "inactivity-warning",
    contactId,
  });
  expect(await disableCommunicationFromLink(server, { ticket: gone })).toEqual({ disabled: false, reason: "ticket" });
  const removed = sealCommunicationDisable(server, {
    accountId,
    identifier: "inactivity-warning",
    contactId: "01900000-0000-7000-8000-000000000000",
  });
  expect(await disableCommunicationFromLink(server, { ticket: removed })).toEqual({
    disabled: false,
    reason: "ticket",
  });
});

test("the link is the site's address, the route, and the ticket", () => {
  expect(COMMUNICATION_DISABLE_PATH).toBe("/communication/disable");
  expect(communicationDisableLink("https://account.example.com", "a+b/c=")).toBe(
    "https://account.example.com/communication/disable?ticket=a%2Bb%2Fc%3D",
  );
  expect(communicationDisableLink("https://example.com/account/", "t")).toBe(
    "https://example.com/account/communication/disable?ticket=t",
  );
});
