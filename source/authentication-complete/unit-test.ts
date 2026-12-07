import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { readLastActiveDay } from "@sharadox/account-web-library/account-activity";
import { requestAuthenticationCode } from "@sharadox/account-web-library/authentication-code-request";
import { completeAuthentication } from "@sharadox/account-web-library/authentication-complete";
import { proveAuthenticationMethod } from "@sharadox/account-web-library/authentication-prove";
import { startActionAuthentication, startAuthentication } from "@sharadox/account-web-library/authentication-start";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication } from "@sharadox/account-web-library/test-application";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { createTestSolution } from "@sharadox/account-web-library/test-solution";

let test_: TestServer;
beforeEach(async () => {
  test_ = await createTestServer();
  const owner = await createTestAccount(test_.server.database, "site-owner");
  await setUpAccountApplication(test_.server, { ownerAccountId: owner.accountId });
});
afterEach(() => test_.close());

/** Sends and proves the first method of a view; answers the new ticket. */
const proveFirst = async (view: { ticket: string; methods: { reference: string }[] }, now = 0) => {
  const reference = view.methods[0]!.reference;
  const sent = await requestAuthenticationCode(test_.server, {
    ticket: view.ticket,
    reference,
    language: "en",
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  const proven = await proveAuthenticationMethod(test_.server, {
    ticket: sent.view.ticket,
    reference,
    code: test_.codes.at(-1)!.code,
    clientAddress: "203.0.113.7",
    solution: await createTestSolution(test_.server, now),
    now,
  });
  if (proven.status !== "proven") throw new Error(proven.reason);
  return proven.view.ticket;
};

test("signing in, once complete, creates an Access without specific Authorizations", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const started = await startAuthentication(test_.server, {
    solution: await createTestSolution(test_.server, 0),
    identification: { kind: "identifier", value: "ana" },
    now: 0,
  });
  if (started.status !== "started") throw new Error(started.reason);
  expect(
    await completeAuthentication(test_.server, {
      ticket: started.view.ticket,
      solution: await createTestSolution(test_.server, 0),
      now: 0,
    }),
  ).toEqual({
    status: "refused",
    reason: "incomplete",
  });
  const ticket = await proveFirst(started.view);
  const done = await completeAuthentication(test_.server, {
    ticket,
    solution: await createTestSolution(test_.server, 1_000),
    now: 1_000,
  });
  if (done.status !== "signed-in") throw new Error(done.status);
  expect(done).toMatchObject({ accountId: ana.accountId, expiresAt: null });
  expect(await readLastActiveDay(test_.server.database, { accountId: ana.accountId })).toBe("1970-01-01");
  const temporary = await completeAuthentication(test_.server, {
    ticket,
    deleteAfterThirtyDays: true,
    solution: await createTestSolution(test_.server, 1_000),
    now: 1_000,
  });
  expect(temporary).toMatchObject({ status: "signed-in", expiresAt: new Date(1_000 + 30 * 86_400_000) });
  const access = await readAccess(test_.server.database, {
    applicationIdentifier: "example",
    token: done.token,
    now: 2_000,
  });
  expect(access).toMatchObject({
    id: done.accessId,
    accountId: ana.accountId,
    authorizations: [],
    authenticatedAt: new Date(1_000),
    type: "human",
  });
  expect(
    await completeAuthentication(test_.server, { ticket: "x", solution: await createTestSolution(test_.server) }),
  ).toEqual({ status: "refused", reason: "ticket" });
});

test("an Email without an account must create one first", async () => {
  const started = await startAuthentication(test_.server, {
    solution: await createTestSolution(test_.server, 0),
    identification: { kind: "email", address: "zed@example.com" },
    now: 0,
  });
  if (started.status !== "started") throw new Error(started.reason);
  const ticket = await proveFirst(started.view);
  expect(
    await completeAuthentication(test_.server, { ticket, solution: await createTestSolution(test_.server, 0), now: 0 }),
  ).toEqual({
    status: "refused",
    reason: "create-account",
  });
});

test("an Action's Authentication marks the Access as authenticated", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const { token } = await createAccess(test_.server.database, {
    type: "application",
    accountId: ana.accountId,
    applicationId: await createTestApplication(test_.server.database, ana.accountId),
  });
  const access = (await readAccess(test_.server.database, { applicationIdentifier: "example", token }))!;
  const started = await startActionAuthentication(test_.server, {
    access,
    solution: await createTestSolution(test_.server, 0),
    now: 0,
  });
  if (started.status !== "started") throw new Error(started.reason);
  const ticket = await proveFirst(started.view);
  expect(
    await completeAuthentication(test_.server, {
      ticket,
      solution: await createTestSolution(test_.server, 5_000),
      now: 5_000,
    }),
  ).toEqual({
    status: "authenticated",
    accessId: access.id,
  });
  expect(
    (await readAccess(test_.server.database, { applicationIdentifier: "example", token }))!.authenticatedAt,
  ).toEqual(new Date(5_000));
  await test_.server.database.deleteFrom("access").execute();
  expect(
    await completeAuthentication(test_.server, {
      ticket,
      solution: await createTestSolution(test_.server, 6_000),
      now: 6_000,
    }),
  ).toEqual({
    status: "refused",
    reason: "ticket",
  });
});

test("refuses a missing, invalid or reused proof of work, signing in or for an Action", async () => {
  await createTestAccount(test_.server.database, "ana");
  const started = await startAuthentication(test_.server, {
    solution: await createTestSolution(test_.server, 0),
    identification: { kind: "identifier", value: "ana" },
    now: 0,
  });
  if (started.status !== "started") throw new Error(started.reason);
  const ticket = await proveFirst(started.view);
  const solution = await createTestSolution(test_.server, 0);
  expect(await completeAuthentication(test_.server, { ticket, solution, now: 0 })).toMatchObject({
    status: "signed-in",
  });
  for (const given of [solution, undefined, { ...solution, nonce: "x" }])
    expect(await completeAuthentication(test_.server, { ticket, solution: given as never, now: 0 })).toEqual({
      status: "refused",
      reason: "proof",
    });
});
