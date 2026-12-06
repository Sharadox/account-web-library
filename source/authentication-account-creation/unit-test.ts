import { afterEach, beforeEach, expect, test } from "vitest";
import { readAccess } from "@sharadox/account-web-library/access-read";
import {
  authenticationIdentifierAvailability,
  createAccountFromAuthentication,
} from "@sharadox/account-web-library/authentication-account-creation";
import { requestAuthenticationCode } from "@sharadox/account-web-library/authentication-code-request";
import { proveAuthenticationMethod } from "@sharadox/account-web-library/authentication-proof";
import { startAuthentication } from "@sharadox/account-web-library/authentication-start";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const provenEmail = async (address: string) => {
  const started = await startAuthentication(test_.server, { identification: { kind: "email", address }, now: 0 });
  if (started.status !== "started") throw new Error(started.reason);
  const reference = started.view.methods[0]!.reference;
  const sent = await requestAuthenticationCode(test_.server, {
    ticket: started.view.ticket,
    reference,
    language: "en",
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, 0),
    now: 0,
  });
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  const proven = await proveAuthenticationMethod(test_.server, {
    ticket: sent.view.ticket,
    reference,
    code: test_.codes.at(-1)!.code,
    clientAddress: "203.0.113.7",
    now: 0,
  });
  if (proven.status !== "proven") throw new Error(proven.reason);
  return { ticket: proven.view.ticket, untouched: started.view.ticket };
};

test("stores the account only once a valid Name and Identifier are given, and signs it in", async () => {
  const { ticket } = await provenEmail("zed@example.com");
  expect(await authenticationIdentifierAvailability(test_.server, { ticket, value: "zed", now: 0 })).toEqual({
    available: true,
  });
  expect(await createAccountFromAuthentication(test_.server, { ticket, name: "", identifier: "zed", now: 0 })).toEqual({
    status: "refused",
    reason: "name",
  });
  expect(await test_.server.database.selectFrom("account").select("id").execute()).toEqual([]);
  const created = await createAccountFromAuthentication(test_.server, {
    ticket,
    name: "Zed",
    identifier: "zed",
    now: 0,
  });
  if (created.status !== "created") throw new Error(created.reason);
  const access = await readAccess(test_.server.database, { token: created.token, now: 1 });
  expect(access).toMatchObject({ accountId: created.accountId, authenticatedAt: new Date(0) });
  expect(
    await createAccountFromAuthentication(test_.server, { ticket, name: "Zed", identifier: "zed2", now: 0 }),
  ).toEqual({
    status: "refused",
    reason: "contact-taken",
  });
});

test("joins the server's Application's Index Authorization Group", async () => {
  const owner = await createTestAccount(test_.server.database, "owner");
  const application = await test_.server.database
    .insertInto("application")
    .values({ key: "example", owner_account_id: owner.accountId })
    .returning("id")
    .executeTakeFirstOrThrow();
  await test_.server.database
    .insertInto("authorization_group")
    .values({ application_id: application.id, key: "index" })
    .execute();
  const { ticket } = await provenEmail("zed@example.com");
  const created = await createAccountFromAuthentication(test_.server, {
    ticket,
    name: "Zed",
    identifier: "zed",
    now: 0,
  });
  if (created.status !== "created") throw new Error(created.reason);
  expect(await test_.server.database.selectFrom("account_authorization_group").select("account_id").execute()).toEqual([
    { account_id: created.accountId },
  ]);
});

test("refuses without a proven Email without an account, or a bad ticket", async () => {
  await createTestAccount(test_.server.database, "ana");
  const { untouched } = await provenEmail("zed@example.com");
  expect(
    await createAccountFromAuthentication(test_.server, { ticket: untouched, name: "Zed", identifier: "zed", now: 0 }),
  ).toEqual({
    status: "refused",
    reason: "incomplete",
  });
  expect(await authenticationIdentifierAvailability(test_.server, { ticket: untouched, value: "zed", now: 0 })).toEqual(
    {
      available: false,
      reason: "ticket",
    },
  );
  const known = await provenEmail("ana@example.com");
  expect(
    await createAccountFromAuthentication(test_.server, { ticket: known.ticket, name: "A", identifier: "a", now: 0 }),
  ).toEqual({
    status: "refused",
    reason: "incomplete",
  });
  expect(await createAccountFromAuthentication(test_.server, { ticket: "x", name: "A", identifier: "a" })).toEqual({
    status: "refused",
    reason: "ticket",
  });
});
