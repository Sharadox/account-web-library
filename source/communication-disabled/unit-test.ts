import { afterEach, beforeEach, expect, test } from "vitest";
import {
  AUTHENTICATION_CODE_COMMUNICATION,
  CONTACT_ADDED_COMMUNICATION,
  disableCommunication,
  enableCommunication,
  isCommunicationEnabled,
  isCommunicationRequired,
  listCommunications,
  listDisabledCommunications,
} from "@sharadox/account-web-library/communication-disabled";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("an account turns Communications off and on again, by identifier, a new kind becoming a row", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  expect(await isCommunicationEnabled(database, { accountId, identifier: "inactivity-warning" })).toBe(true);
  expect(await disableCommunication(database, { accountId, identifier: "inactivity-warning" })).toEqual({
    disabled: true,
  });
  await disableCommunication(database, { accountId, identifier: "Inactivity-Warning" });
  await disableCommunication(database, { accountId, identifier: "access-created" });
  expect(await listDisabledCommunications(database, { accountId })).toEqual(["access-created", "inactivity-warning"]);
  expect(await isCommunicationEnabled(database, { accountId, identifier: "inactivity-warning" })).toBe(false);
  expect(await isCommunicationEnabled(database, { accountId, identifier: "newsletter" })).toBe(true);
  expect(await enableCommunication(database, { accountId, identifier: "INACTIVITY-WARNING" })).toEqual({
    enabled: true,
  });
  expect(await isCommunicationEnabled(database, { accountId, identifier: "inactivity-warning" })).toBe(true);
  expect(await database.selectFrom("communication").select("identifier").orderBy("identifier").execute()).toEqual([
    { identifier: "access-created" },
    { identifier: "authentication-code" },
    { identifier: "contact-added" },
    { identifier: "inactivity-warning" },
  ]);
});

test("required Communications (Authentication Codes, an Email added) are never turned off; identifiers are checked", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  expect(AUTHENTICATION_CODE_COMMUNICATION).toBe("authentication-code");
  expect(CONTACT_ADDED_COMMUNICATION).toBe("contact-added");
  for (const identifier of ["authentication-code", "Contact-Added"]) {
    expect(await isCommunicationRequired(database, identifier)).toBe(true);
    expect(await disableCommunication(database, { accountId, identifier })).toEqual({
      disabled: false,
      reason: "required",
    });
    expect(await isCommunicationEnabled(database, { accountId, identifier })).toBe(true);
  }
  expect(await isCommunicationRequired(database, "inactivity-warning")).toBe(false);
  expect(await disableCommunication(database, { accountId, identifier: "Bad Key" })).toEqual({
    disabled: false,
    reason: "system-identifier-invalid",
  });
});

test("every Communication, with whether it is required and on for the account", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  const other = await createTestAccount(database, "bea");
  await disableCommunication(database, { accountId, identifier: "inactivity-warning" });
  await disableCommunication(database, { accountId: other.accountId, identifier: "newsletter" });
  expect(await listCommunications(database, { accountId })).toEqual([
    { identifier: "authentication-code", required: true, enabled: true },
    { identifier: "contact-added", required: true, enabled: true },
    { identifier: "inactivity-warning", required: false, enabled: false },
    { identifier: "newsletter", required: false, enabled: true },
  ]);
});
