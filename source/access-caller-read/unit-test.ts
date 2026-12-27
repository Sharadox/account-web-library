import { afterEach, beforeEach, expect, test } from "vitest";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { readCallerAccess } from "@sharadox/account-web-library/access-caller-read";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { setUpSubApplication } from "@sharadox/account-web-library/sub-application-set-up";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
let ana: { accountId: string };
let bea: { accountId: string };
let ids: { example: string; calendar: string };
beforeEach(async () => {
  context = await createTestServer();
  const { database } = context.server;
  const owner = await createTestAccount(database, "owner");
  ana = await createTestAccount(database, "ana");
  bea = await createTestAccount(database, "bea");
  const { applicationId: example } = await setUpAccountApplication(context.server, { ownerAccountId: owner.accountId });
  const { applicationId: calendar } = await setUpSubApplication(context.server, {
    identifier: "calendar",
    parentIdentifier: "example",
    rolePrefix: "calendar",
    actions: [],
    roles: [],
  });
  ids = { example, calendar };
});
afterEach(() => context.close());

const COOKIE_NAMES = { access: "__Secure-access", current: "__Secure-access-current" };
const read = (headers: Record<string, string>) =>
  readCallerAccess(new Request("https://calendar.example.com/api/x", { headers }), {
    database: context.server.database,
    applicationIdentifier: "calendar",
    parentApplicationIdentifier: "example",
    cookieNames: COOKIE_NAMES,
  });
const signIn = async (accountId: string, applicationId: string, type: "human" | "artificial-intelligence" = "human") =>
  createAccess(context.server.database, { type, accountId, applicationId });

test("a Bearer token of the product's own Application, never one of the parent", async () => {
  const agent = await signIn(ana.accountId, ids.calendar, "artificial-intelligence");
  expect(await read({ authorization: `Bearer ${agent.token}` })).toEqual({
    access: expect.objectContaining({ id: agent.accessId, accountId: ana.accountId }),
    cookie: false,
  });
  const parent = await signIn(ana.accountId, ids.example);
  expect(await read({ authorization: `Bearer ${parent.token}` })).toEqual({ access: null, cookie: false });
  // A Bearer header wins over the cookie, even a wrong one.
  expect(await read({ authorization: "Bearer nope", cookie: `${COOKIE_NAMES.access}=${parent.token}` })).toEqual({
    access: null,
    cookie: false,
  });
});

test("else the account site's session cookie: the account chosen in current, else the newest signed in", async () => {
  const first = await signIn(ana.accountId, ids.example);
  const second = await signIn(bea.accountId, ids.example);
  const both = `${COOKIE_NAMES.access}=${encodeURIComponent(`${first.token}.${second.token}`)}`;
  expect(await read({ cookie: both })).toEqual({
    access: expect.objectContaining({ id: second.accessId }),
    cookie: true,
  });
  expect(await read({ cookie: `other=1; ${both}; ${COOKIE_NAMES.current}=${first.accessId}` })).toEqual({
    access: expect.objectContaining({ id: first.accessId }),
    cookie: true,
  });
  // A token of the product's own Application is no sign-in of the account site; one that is no longer valid is skipped.
  const own = await signIn(ana.accountId, ids.calendar);
  expect(await read({ cookie: `${COOKIE_NAMES.access}=${own.token}.gone` })).toEqual({ access: null, cookie: true });
  expect(await read({ cookie: `${COOKIE_NAMES.access}=` })).toEqual({ access: null, cookie: false });
  expect(await read({})).toEqual({ access: null, cookie: false });
});

test("without cookie names only Bearer tokens count", async () => {
  const first = await signIn(ana.accountId, ids.example);
  expect(
    await readCallerAccess(
      new Request("https://calendar.example.com/", { headers: { cookie: `${COOKIE_NAMES.access}=${first.token}` } }),
      { database: context.server.database, applicationIdentifier: "calendar", parentApplicationIdentifier: "example" },
    ),
  ).toEqual({ access: null, cookie: false });
});
