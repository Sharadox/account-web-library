import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readAccess } from "@sharadox/account-web-library/access-read";
import { readAccountLanguage } from "@sharadox/account-web-library/account-language";
import { readLastActiveDay } from "@sharadox/account-web-library/account-activity";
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
beforeEach(async () => {
  test_ = await createTestServer();
  const owner = await createTestAccount(test_.server.database, "site-owner");
  await setUpAccountApplication(test_.server, { ownerAccountId: owner.accountId });
});
afterEach(() => test_.close());

const solve = () => createTestSolution(test_.server, 0);

const provenEmail = async (address: string) => {
  const started = await startAuthentication(test_.server, {
    identification: { kind: "email", address },
    solution: await solve(),
    now: 0,
  });
  if (started.status !== "started") throw new Error(started.reason);
  const reference = started.view.methods[0]!.reference;
  const sent = await requestAuthenticationCode(test_.server, {
    ticket: started.view.ticket,
    reference,
    language: "en",
    clientAddress: "203.0.113.7",
    solution: await solve(),
    now: 0,
  });
  if (sent.status !== "sent") throw new Error(sent.reason);
  await sent.deliver();
  const proven = await proveAuthenticationMethod(test_.server, {
    ticket: sent.view.ticket,
    reference,
    code: test_.codes.at(-1)!.code,
    clientAddress: "203.0.113.7",
    solution: await solve(),
    now: 0,
  });
  if (proven.status !== "proven") throw new Error(proven.reason);
  return { ticket: proven.view.ticket, untouched: started.view.ticket };
};

test("stores the account only once a valid Name and Identifier are given, and signs it in", async () => {
  const { ticket } = await provenEmail("zed@example.com");
  expect(
    await authenticationIdentifierAvailability(test_.server, { solution: await solve(), ticket, value: "zed", now: 0 }),
  ).toEqual({
    available: true,
  });
  expect(
    await createAccountFromAuthentication(test_.server, {
      solution: await solve(),
      ticket,
      name: "",
      identifier: "zed",
      now: 0,
    }),
  ).toEqual({
    status: "refused",
    reason: "name",
  });
  expect(await test_.server.database.selectFrom("account").select("id").execute()).toHaveLength(1);
  const created = await createAccountFromAuthentication(test_.server, {
    solution: await solve(),
    ticket,
    name: "Zed",
    identifier: "zed",
    now: 0,
  });
  if (created.status !== "created") throw new Error(created.reason);
  // Its creation day is its last active day too, and is recorded as such.
  expect(await readLastActiveDay(test_.server.database, { accountId: created.accountId })).toBe("1970-01-01");
  expect(await test_.server.database.selectFrom("account_activity").select("account_id").execute()).toEqual([
    { account_id: created.accountId },
  ]);
  const access = await readAccess(test_.server.database, {
    applicationIdentifier: "example",
    token: created.token,
    now: 1,
  });
  expect(access).toMatchObject({ accountId: created.accountId, authenticatedAt: new Date(0), expiresAt: null });
  expect(created.expiresAt).toBeNull();
  expect(
    await createAccountFromAuthentication(test_.server, {
      solution: await solve(),
      ticket,
      name: "Zed",
      identifier: "zed2",
      now: 0,
    }),
  ).toEqual({
    status: "refused",
    reason: "contact-taken",
  });
});

test("joins the server's Application's Index Authorization Group", async () => {
  const { ticket } = await provenEmail("zed@example.com");
  const created = await createAccountFromAuthentication(test_.server, {
    solution: await solve(),
    ticket,
    name: "Zed",
    identifier: "zed",
    deleteAfterThirtyDays: true,
    now: 0,
  });
  if (created.status !== "created") throw new Error(created.reason);
  expect(created.expiresAt).toEqual(new Date(30 * 86_400_000));
  expect(
    await test_.server.database
      .selectFrom("account_authorization_group")
      .select("account_id")
      .where("account_id", "=", created.accountId)
      .execute(),
  ).toEqual([{ account_id: created.accountId }]);
});

test("keeps the language the person was using when the Application speaks it, else English", async () => {
  const owner = await test_.server.database
    .selectFrom("application")
    .select("owner_account_id")
    .executeTakeFirstOrThrow();
  test_.server.application = { ...test_.server.application, languages: ["pt-PT"] };
  await setUpAccountApplication(test_.server, { ownerAccountId: owner.owner_account_id });
  const accounts = [];
  for (const [identifier, language] of [
    ["portuguese", "pt-PT"],
    ["french", "fr"],
    ["unknown", undefined],
  ] as const) {
    const { ticket } = await provenEmail(`${identifier}@example.com`);
    const created = await createAccountFromAuthentication(test_.server, {
      solution: await solve(),
      ticket,
      name: "Someone",
      identifier,
      language,
      now: 0,
    });
    if (created.status !== "created") throw new Error(created.reason);
    accounts.push(await readAccountLanguage(test_.server, { accountId: created.accountId }));
  }
  expect(accounts).toEqual([
    { chosen: "pt-PT", language: "pt-PT" },
    { chosen: null, language: "en" },
    { chosen: null, language: "en" },
  ]);
});

test("refuses without a proven Email without an account, or a bad ticket", async () => {
  await createTestAccount(test_.server.database, "ana");
  const { untouched } = await provenEmail("zed@example.com");
  expect(
    await createAccountFromAuthentication(test_.server, {
      solution: await solve(),
      ticket: untouched,
      name: "Zed",
      identifier: "zed",
      now: 0,
    }),
  ).toEqual({
    status: "refused",
    reason: "incomplete",
  });
  expect(
    await authenticationIdentifierAvailability(test_.server, {
      solution: await solve(),
      ticket: untouched,
      value: "zed",
      now: 0,
    }),
  ).toEqual({
    available: false,
    reason: "ticket",
  });
  const known = await provenEmail("ana@example.com");
  expect(
    await createAccountFromAuthentication(test_.server, {
      solution: await solve(),
      ticket: known.ticket,
      name: "A",
      identifier: "a",
      now: 0,
    }),
  ).toEqual({
    status: "refused",
    reason: "incomplete",
  });
  expect(
    await createAccountFromAuthentication(test_.server, {
      solution: await solve(),
      ticket: "x",
      name: "A",
      identifier: "a",
      now: 0,
    }),
  ).toEqual({
    status: "refused",
    reason: "ticket",
  });
});

test("checking an Identifier and creating the account refuse a missing, invalid or reused proof of work", async () => {
  const { ticket } = await provenEmail("zed@example.com");
  const solution = await solve();
  expect(await authenticationIdentifierAvailability(test_.server, { ticket, value: "zed", solution, now: 0 })).toEqual({
    available: true,
  });
  for (const given of [solution, undefined, { ...solution, nonce: "x" }]) {
    expect(
      await authenticationIdentifierAvailability(test_.server, {
        ticket,
        value: "zed",
        solution: given as never,
        now: 0,
      }),
    ).toEqual({ available: false, reason: "proof" });
    expect(
      await createAccountFromAuthentication(test_.server, {
        ticket,
        name: "Zed",
        identifier: "zed",
        solution: given as never,
        now: 0,
      }),
    ).toEqual({ status: "refused", reason: "proof" });
  }
  expect(await test_.server.database.selectFrom("account").select("id").execute()).toHaveLength(1);
});
