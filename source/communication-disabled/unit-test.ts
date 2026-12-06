import { afterEach, beforeEach, expect, test } from "vitest";
import {
  AUTHENTICATION_CODE_COMMUNICATION,
  disableCommunication,
  enableCommunication,
  isCommunicationEnabled,
  listDisabledCommunications,
} from "@sharadox/account-web-library/communication-disabled";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("an account turns Communications off and on again, by identifier", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  expect(await isCommunicationEnabled(database, { accountId, identifier: "contact-added" })).toBe(true);
  expect(await disableCommunication(database, { accountId, identifier: "contact-added" })).toEqual({ disabled: true });
  await disableCommunication(database, { accountId, identifier: "contact-added" });
  await disableCommunication(database, { accountId, identifier: "access-created" });
  expect(await listDisabledCommunications(database, { accountId })).toEqual(["access-created", "contact-added"]);
  expect(await isCommunicationEnabled(database, { accountId, identifier: "contact-added" })).toBe(false);
  expect(await enableCommunication(database, { accountId, identifier: "contact-added" })).toEqual({ enabled: true });
  expect(await isCommunicationEnabled(database, { accountId, identifier: "contact-added" })).toBe(true);
});

test("Communications about Authentication Codes are never turned off; identifiers are checked", async () => {
  const { database } = context.server;
  const { accountId } = await createTestAccount(database, "ana");
  expect(AUTHENTICATION_CODE_COMMUNICATION).toBe("authentication-code");
  expect(await disableCommunication(database, { accountId, identifier: "authentication-code" })).toEqual({
    disabled: false,
    reason: "required",
  });
  expect(await disableCommunication(database, { accountId, identifier: "authentication-code-sent" })).toEqual({
    disabled: false,
    reason: "required",
  });
  expect(await disableCommunication(database, { accountId, identifier: "Bad Key" })).toEqual({
    disabled: false,
    reason: "system-identifier-invalid",
  });
  expect(await isCommunicationEnabled(database, { accountId, identifier: "authentication-code" })).toBe(true);
});
