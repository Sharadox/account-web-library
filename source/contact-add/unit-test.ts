import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { confirmContactAdd, requestContactAdd } from "@sharadox/account-web-library/contact-add";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { setAccountLanguage } from "@sharadox/account-web-library/account-language";
import { disableCommunication } from "@sharadox/account-web-library/communication-disabled";
import { listApplicationCommunications } from "@sharadox/account-web-library/communication";
import { listAuthenticationMethods } from "@sharadox/account-web-library/authentication-method";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const request = async (accountId: string, address: string, now = 0) =>
  requestContactAdd(test_.server, {
    accountId,
    address,
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });

/** An account in the server's own Application, set up. */
const inApplication = async (identifier: string) => {
  const created = await createTestAccount(test_.server.database, identifier);
  const { applicationId } = await setUpAccountApplication(test_.server, { ownerAccountId: created.accountId });
  return { ...created, applicationId };
};

test("an Email joins the account once its code is proven, and the account's other Emails are told", async () => {
  const ana = await inApplication("ana");
  const sent = await request(ana.accountId, " New@Example.com ");
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  const code = test_.codes[0]!.code;
  expect(test_.codes[0]!.address).toBe("new@example.com");
  const wrong = await confirmContactAdd(test_.server, {
    accountId: ana.accountId,
    contactId: sent.contactId,
    code: code === "000000" ? "111111" : "000000",
    clientAddress: "203.0.113.7",
    now: 1,
  });
  expect(wrong).toEqual({ added: false, reason: "incorrect" });
  const added = await confirmContactAdd(test_.server, {
    accountId: ana.accountId,
    contactId: sent.contactId,
    code,
    required: true,
    clientAddress: "203.0.113.7",
    now: 1,
  });
  if (!added.added) throw new Error(added.reason);
  await added.deliver();
  // The other Emails are told (each with its link to turn it off), and the bell; never the new Email.
  expect(test_.communications).toEqual([
    {
      address: "ana@example.com",
      language: "en",
      content: { type: "contact-added", address: "new@example.com" },
      disablingTicket: expect.any(String),
    },
  ]);
  expect(
    (
      await listApplicationCommunications(test_.server.database, {
        accountId: ana.accountId,
        applicationId: ana.applicationId,
      })
    ).items,
  ).toEqual([expect.objectContaining({ identifier: "contact-added" })]);
  const methods = (await listAuthenticationMethods(test_.server.database, { keyring, accountId: ana.accountId })).items;
  expect(methods.map((method) => (method.type === "email" ? [method.address, method.required] : []))).toEqual([
    ["ana@example.com", false],
    ["new@example.com", true],
  ]);
});

test("the Communication goes in the account's language, as does the new Email's code", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  test_.server.application = { ...test_.server.application, languages: ["pt"] };
  await setUpAccountApplication(test_.server, { ownerAccountId: ana.accountId });
  await setAccountLanguage(test_.server, { accountId: ana.accountId, language: "pt" });
  const sent = await request(ana.accountId, "new@example.com");
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  const added = await confirmContactAdd(test_.server, {
    accountId: ana.accountId,
    contactId: sent.contactId,
    code: test_.codes[0]!.code,
    clientAddress: "203.0.113.7",
    now: 1,
  });
  if (!added.added) throw new Error(added.reason);
  await added.deliver();
  expect(test_.codes.map(({ language }) => language)).toEqual(["pt"]);
  expect(test_.communications).toEqual([
    expect.objectContaining({
      address: "ana@example.com",
      language: "pt",
      content: { type: "contact-added", address: "new@example.com" },
    }),
  ]);
});

test("refuses an invalid address, one already the account's, and (once proven) one of another account", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  await createTestAccount(test_.server.database, "bea");
  expect(await request(ana.accountId, "nope")).toEqual({ status: "refused", reason: "address" });
  expect(await request(ana.accountId, "ana@example.com")).toEqual({ status: "refused", reason: "already" });
  const sent = await request(ana.accountId, "bea@example.com");
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  expect(
    await confirmContactAdd(test_.server, {
      accountId: ana.accountId,
      contactId: sent.contactId,
      code: test_.codes[0]!.code,
      clientAddress: "203.0.113.7",
      now: 1,
    }),
  ).toEqual({ added: false, reason: "taken" });
  test_.server.limits = { difficulty: 1, verificationsPerAddress: { capacity: 1, refillPerSecond: 1 / 60 } };
  await confirmContactAdd(test_.server, {
    accountId: ana.accountId,
    contactId: sent.contactId,
    code: "1",
    clientAddress: "198.51.100.1",
    now: 0,
  });
  expect(
    await confirmContactAdd(test_.server, {
      accountId: ana.accountId,
      contactId: sent.contactId,
      code: "1",
      clientAddress: "198.51.100.1",
      now: 0,
    }),
  ).toEqual({ added: false, reason: "rate-limit", retryAfterSeconds: 60 });
  const refused = await request(ana.accountId, "other@example.com", 0);
  expect(refused.status).toBe("sent");
  expect(await request(ana.accountId, "other@example.com", 1_000)).toMatchObject({
    status: "refused",
    reason: "too-soon",
  });
});

test("an account that turned it off for its Contact and in the Application isn't told", async () => {
  const ana = await inApplication("ana");
  const off = { accountId: ana.accountId, identifier: "contact-added" };
  await disableCommunication(test_.server.database, { ...off, type: "contact", contactId: ana.contactId });
  await disableCommunication(test_.server.database, { ...off, type: "application", applicationId: ana.applicationId });
  const sent = await request(ana.accountId, "new@example.com");
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  const added = await confirmContactAdd(test_.server, {
    accountId: ana.accountId,
    contactId: sent.contactId,
    code: test_.codes[0]!.code,
    clientAddress: "203.0.113.7",
    now: 1,
  });
  if (!added.added) throw new Error(added.reason);
  await added.deliver();
  expect(test_.communications).toEqual([]);
  expect(
    (
      await listApplicationCommunications(test_.server.database, {
        accountId: ana.accountId,
        applicationId: ana.applicationId,
      })
    ).items,
  ).toEqual([]);
});
