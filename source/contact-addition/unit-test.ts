import { afterEach, beforeEach, expect, test } from "vitest";
import { confirmContactAddition, requestContactAddition } from "@sharadox/account-web-library/contact-addition";
import { listAuthenticationMethods } from "@sharadox/account-web-library/authentication-method";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const request = async (accountId: string, address: string, now = 0) =>
  requestContactAddition(test_.server, {
    accountId,
    address,
    language: "en",
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });

test("an Email joins the account once its code is proven, and the account's other Emails are told", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const sent = await request(ana.accountId, " New@Example.com ");
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  const code = test_.codes[0]!.code;
  expect(test_.codes[0]!.address).toBe("new@example.com");
  const wrong = await confirmContactAddition(test_.server, {
    accountId: ana.accountId,
    contactId: sent.contactId,
    code: code === "000000" ? "111111" : "000000",
    language: "en",
    clientAddress: "203.0.113.7",
    now: 1,
  });
  expect(wrong).toEqual({ added: false, reason: "incorrect" });
  const added = await confirmContactAddition(test_.server, {
    accountId: ana.accountId,
    contactId: sent.contactId,
    code,
    required: true,
    language: "en",
    clientAddress: "203.0.113.7",
    now: 1,
  });
  if (!added.added) throw new Error(added.reason);
  await added.deliver();
  expect(test_.notices).toEqual([
    { address: "ana@example.com", language: "en", notice: { kind: "contact-added", address: "new@example.com" } },
  ]);
  const methods = await listAuthenticationMethods(test_.server.database, { accountId: ana.accountId });
  expect(methods.map((method) => (method.kind === "email" ? [method.address, method.required] : []))).toEqual([
    ["ana@example.com", false],
    ["new@example.com", true],
  ]);
});

test("an account that disabled the notice isn't told", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  await test_.server.database
    .insertInto("communication_disabled")
    .values({ account_id: ana.accountId, identifier: "contact-added" })
    .execute();
  const sent = await request(ana.accountId, "new@example.com");
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  const added = await confirmContactAddition(test_.server, {
    accountId: ana.accountId,
    contactId: sent.contactId,
    code: test_.codes[0]!.code,
    language: "en",
    clientAddress: "203.0.113.7",
    now: 1,
  });
  if (!added.added) throw new Error(added.reason);
  await added.deliver();
  expect(test_.notices).toEqual([]);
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
    await confirmContactAddition(test_.server, {
      accountId: ana.accountId,
      contactId: sent.contactId,
      code: test_.codes[0]!.code,
      language: "en",
      clientAddress: "203.0.113.7",
      now: 1,
    }),
  ).toEqual({ added: false, reason: "taken" });
  test_.server.limits = { difficulty: 1, verificationsPerAddress: { capacity: 1, refillPerSecond: 1 / 60 } };
  await confirmContactAddition(test_.server, {
    accountId: ana.accountId,
    contactId: sent.contactId,
    code: "1",
    language: "en",
    clientAddress: "198.51.100.1",
    now: 0,
  });
  expect(
    await confirmContactAddition(test_.server, {
      accountId: ana.accountId,
      contactId: sent.contactId,
      code: "1",
      language: "en",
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
