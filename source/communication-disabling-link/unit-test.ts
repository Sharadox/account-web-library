import { afterEach, beforeEach, expect, test } from "vitest";
import { isCommunicationEnabled } from "@sharadox/account-web-library/communication-disabled";
import {
  COMMUNICATION_DISABLING_PATH,
  communicationDisablingLink,
  disableCommunicationFromLink,
  sealCommunicationDisabling,
} from "@sharadox/account-web-library/communication-disabling-link";
import { sealTicket } from "@sharadox/account-web-library/sealed-ticket";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const DAY = 86_400_000;

test("a link turns one Communication off without a Sign In, for 60 days, and again changes nothing", async () => {
  const { server } = context;
  const { accountId } = await createTestAccount(server.database, "ana");
  const ticket = sealCommunicationDisabling(server, { accountId, identifier: "inactivity-warning", now: 0 });
  expect(await disableCommunicationFromLink(server, { ticket, now: 60 * DAY })).toEqual({
    disabled: false,
    reason: "ticket",
  });
  expect(await isCommunicationEnabled(server.database, { accountId, identifier: "inactivity-warning" })).toBe(true);
  expect(await disableCommunicationFromLink(server, { ticket, now: 60 * DAY - 1 })).toEqual({
    disabled: true,
    identifier: "inactivity-warning",
  });
  expect(await disableCommunicationFromLink(server, { ticket, now: 60 * DAY - 1 })).toEqual({
    disabled: true,
    identifier: "inactivity-warning",
  });
  expect(await isCommunicationEnabled(server.database, { accountId, identifier: "inactivity-warning" })).toBe(false);
  expect(await isCommunicationEnabled(server.database, { accountId, identifier: "contact-added" })).toBe(true);
});

test("refuses bad tickets, tickets for another purpose, deleted accounts and Authentication Codes", async () => {
  const { server } = context;
  const { accountId } = await createTestAccount(server.database, "ana");
  expect(await disableCommunicationFromLink(server, { ticket: "nonsense" })).toEqual({
    disabled: false,
    reason: "ticket",
  });
  const other = sealTicket(
    { accountId, identifier: "inactivity-warning" },
    { secret: server.secret, purpose: "authentication", lifetimeSeconds: 60 },
  );
  expect(await disableCommunicationFromLink(server, { ticket: other })).toEqual({ disabled: false, reason: "ticket" });
  const code = sealCommunicationDisabling(server, { accountId, identifier: "authentication-code" });
  expect(await disableCommunicationFromLink(server, { ticket: code })).toEqual({
    disabled: false,
    reason: "required",
  });
  const invalid = sealCommunicationDisabling(server, { accountId, identifier: "Not An Identifier" });
  expect(await disableCommunicationFromLink(server, { ticket: invalid })).toEqual({
    disabled: false,
    reason: "system-identifier-invalid",
  });
  const gone = sealCommunicationDisabling(server, {
    accountId: "01900000-0000-7000-8000-000000000000",
    identifier: "inactivity-warning",
  });
  expect(await disableCommunicationFromLink(server, { ticket: gone })).toEqual({ disabled: false, reason: "ticket" });
});

test("the link is the site's address, the route, and the ticket", () => {
  expect(COMMUNICATION_DISABLING_PATH).toBe("/communication-disabling");
  expect(communicationDisablingLink("https://account.example.com", "a+b/c=")).toBe(
    "https://account.example.com/communication-disabling?ticket=a%2Bb%2Fc%3D",
  );
  expect(communicationDisablingLink("https://example.com/account/", "t")).toBe(
    "https://example.com/account/communication-disabling?ticket=t",
  );
});
