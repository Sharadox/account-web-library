import { afterEach, beforeEach, expect, test } from "vitest";
import { setUpAccountApplication } from "@sharadox/account-web-library/account-application";
import { createAccess } from "@sharadox/account-web-library/access-create";
import { createApplicationSecret } from "@sharadox/account-web-library/application-secret";
import { handleApplicationTokenRequest } from "@sharadox/account-web-library/application-token-endpoint";
import {
  COMMUNICATION_SEND_OPENAPI,
  COMMUNICATION_SEND_PATH,
  answerCommunicationSend,
} from "@sharadox/account-web-library/communication-send-answer";
import type { CommunicationSendOptions } from "@sharadox/account-web-library/communication-send-answer/type";
import { listApplicationCommunications } from "@sharadox/account-web-library/communication";
import { disableCommunication } from "@sharadox/account-web-library/communication-disabled";
import { setUpSubApplication } from "@sharadox/account-web-library/sub-application-set-up";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestApplication, joinTestApplication } from "@sharadox/account-web-library/test-application";
import { TEST_EVENT_REMINDER } from "@sharadox/account-web-library/test-communication";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

const ORIGIN = "https://development.calendar.example.com";
const ADDRESS = `${ORIGIN}/en/calendar/day`;
const VALUES = { startsAt: "2027-01-04T14:00:00Z", timeZone: "Europe/Lisbon", allDay: false, address: ADDRESS };

let context: TestServer;
let owner: string;
let calendarId: string;
let token: string;
let ana: { accountId: string; contactId: string };
const options: CommunicationSendOptions = {
  applications: [{ identifier: "calendar", origins: [ORIGIN], communications: [TEST_EVENT_REMINDER] }],
  now: 10_000,
};

/** A client_credentials token of an Application from the token endpoint, as a product gets it. */
const clientToken = async (identifier: string, applicationId: string) => {
  const secret = await createApplicationSecret(context.server.database, { actorAccountId: owner, applicationId });
  if (!secret.created) throw new Error(secret.reason);
  const response = await handleApplicationTokenRequest(
    context.server,
    new Request("https://development.account.example.com/api/oauth/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${Buffer.from(`${identifier}:${secret.secret}`).toString("base64")}`,
      },
      body: "grant_type=client_credentials",
    }),
    { clientAddress: "203.0.113.7", now: 10_000 },
  );
  return ((await response.json()) as { access_token: string }).access_token;
};

beforeEach(async () => {
  context = await createTestServer();
  const { server } = context;
  owner = (await createTestAccount(server.database, "owner")).accountId;
  await setUpAccountApplication(server, { ownerAccountId: owner });
  ({ applicationId: calendarId } = await setUpSubApplication(server, {
    identifier: "calendar",
    parentIdentifier: "example",
    rolePrefix: "calendar",
    actions: [],
    roles: [],
    communications: [TEST_EVENT_REMINDER],
  }));
  ana = await createTestAccount(server.database, "ana", { applicationIdentifier: "example" });
  await joinTestApplication(server.database, { accountId: ana.accountId, applicationId: calendarId });
  token = await clientToken("calendar", calendarId);
});
afterEach(() => context.close());

const send = async (
  body: unknown,
  {
    bearer = token,
    method = "POST",
    given = options,
  }: { bearer?: string | null; method?: string; given?: CommunicationSendOptions } = {},
) => {
  const response = await answerCommunicationSend(
    context.server,
    new Request(`https://development.account.example.com${COMMUNICATION_SEND_PATH}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(bearer === null ? {} : { authorization: `Bearer ${bearer}` }),
      },
      ...(method === "POST" ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
    }),
    given,
  );
  return { status: response.status, body: await response.json(), headers: response.headers };
};
const reminder = (overrides: Record<string, unknown> = {}) => ({
  accountId: ana.accountId,
  communication: "event-reminder",
  values: VALUES,
  ...overrides,
});

test("sends a product's declared Communication to an account it has: the bell in the product, the Emails, never the address to the product", async () => {
  const answer = await send(reminder());
  expect(answer).toEqual({
    status: 200,
    body: { status: "done", result: { application: true, contacts: 1 } },
    headers: expect.any(Headers),
  });
  expect(answer.headers.get("cache-control")).toBe("private, no-store");
  expect(JSON.stringify(answer.body)).not.toContain("@");
  expect(
    (
      await listApplicationCommunications(context.server.database, {
        accountId: ana.accountId,
        applicationId: calendarId,
      })
    ).items,
  ).toEqual([expect.objectContaining({ identifier: "event-reminder", applicationIdentifier: "calendar" })]);
  const [delivery] = context.communications;
  expect(delivery!.address).toBe("ana@example.com");
  expect(delivery!.language).toBe("en");
  expect(delivery!.disablingTicket).toEqual(expect.any(String));
  expect((delivery!.content as { message: (language: string) => unknown }).message("en")).toEqual({
    subject: "You Have an Event at 14:00",
    text: "You have an event at 14:00",
    button: { label: "Open Your Calendar", address: ADDRESS },
  });
});

test("an account that turned it off gets nothing, and the product learns only that", async () => {
  await disableCommunication(context.server.database, {
    accountId: ana.accountId,
    identifier: "event-reminder",
    type: "contact",
    contactId: ana.contactId,
  });
  expect((await send(reminder())).body).toEqual({ status: "done", result: { application: true, contacts: 0 } });
  expect(context.communications).toEqual([]);
});

test("refuses without a valid Bearer token of the product's own Application", async () => {
  const access = { status: 401, body: { status: "refused", reason: "access" } };
  expect(await send(reminder(), { bearer: null })).toMatchObject(access);
  expect(await send(reminder(), { bearer: "not-a-token" })).toMatchObject(access);
  expect(await send(reminder(), { bearer: "" })).toMatchObject(access);
  // Expired: the token lasts an hour.
  expect(await send(reminder(), { given: { ...options, now: 10_000 + 3_600_000 } })).toMatchObject(access);
  // A person's sign-in, or anyone's Access that isn't the Application's own, is no product.
  const { token: human } = await createAccess(context.server.database, {
    type: "human",
    accountId: owner,
    applicationId: calendarId,
  });
  expect(await send(reminder(), { bearer: human })).toMatchObject(access);
  const { token: someone } = await createAccess(context.server.database, {
    type: "application",
    accountId: ana.accountId,
    applicationId: calendarId,
  });
  expect(await send(reminder(), { bearer: someone })).toMatchObject(access);
  // Even the owner's own Application Access, unless it is the one client_credentials gives (it may do no Action).
  const { token: ownerAccess } = await createAccess(context.server.database, {
    type: "application",
    accountId: owner,
    applicationId: calendarId,
  });
  expect(await send(reminder(), { bearer: ownerAccess })).toMatchObject(access);
  expect(context.communications).toEqual([]);
});

test("refuses an Application that isn't a configured sub-Application of this account site", async () => {
  const refused = { status: 403, body: { status: "refused", reason: "application" } };
  // A sub-Application set up, but not configured here.
  expect(await send(reminder(), { given: { applications: [], now: 10_000 } })).toMatchObject(refused);
  // Configured, but not a sub-Application of this account site's Application.
  const shopId = await createTestApplication(context.server.database, owner, "shop");
  const shop = await clientToken("shop", shopId);
  expect(
    await send(reminder(), {
      bearer: shop,
      given: {
        applications: [{ identifier: "shop", origins: [ORIGIN], communications: [TEST_EVENT_REMINDER] }],
        now: 10_000,
      },
    }),
  ).toMatchObject(refused);
});

test("channels narrow one sending to the bell, the Emails, or both, never past the account's own settings", async () => {
  const bell = async () =>
    (
      await listApplicationCommunications(context.server.database, {
        accountId: ana.accountId,
        applicationId: calendarId,
      })
    ).items.length;
  expect((await send(reminder({ channels: { application: true, contacts: false } }))).body).toEqual({
    status: "done",
    result: { application: true, contacts: 0 },
  });
  expect(context.communications).toEqual([]);
  expect(await bell()).toBe(1);
  expect((await send(reminder({ channels: { application: false, contacts: true } }))).body).toEqual({
    status: "done",
    result: { application: false, contacts: 1 },
  });
  expect(context.communications).toHaveLength(1);
  expect(await bell()).toBe(1);
  expect((await send(reminder({ channels: { application: true, contacts: true } }))).body).toEqual({
    status: "done",
    result: { application: true, contacts: 1 },
  });
  // The account turned the Emails off: asking for them doesn't widen it.
  await disableCommunication(context.server.database, {
    accountId: ana.accountId,
    identifier: "event-reminder",
    type: "contact",
    contactId: ana.contactId,
  });
  expect((await send(reminder({ channels: { application: false, contacts: true } }))).body).toEqual({
    status: "done",
    result: { application: false, contacts: 0 },
  });
});

test("refuses channels that aren't two booleans, or that turn both off", async () => {
  const input = { status: 400, body: { status: "refused", reason: "input" } };
  expect(await send(reminder({ channels: { application: false, contacts: false } }))).toMatchObject(input);
  expect(await send(reminder({ channels: { application: true } }))).toMatchObject(input);
  expect(await send(reminder({ channels: { application: true, contacts: "yes" } }))).toMatchObject(input);
  expect(await send(reminder({ channels: { application: true, contacts: true, push: true } }))).toMatchObject(input);
  expect(await send(reminder({ channels: null }))).toMatchObject(input);
  expect(await send(reminder({ channels: [true, true] }))).toMatchObject(input);
});

test("refuses what isn't a sending: another method, a body that isn't one, a malformed account or Communication", async () => {
  expect(await send(undefined, { method: "GET" })).toMatchObject({
    status: 405,
    body: { status: "refused", reason: "method" },
  });
  const input = { status: 400, body: { status: "refused", reason: "input" } };
  expect(await send("not json")).toMatchObject(input);
  expect(await send(reminder({ accountId: "ana" }))).toMatchObject(input);
  expect(await send(reminder({ accountId: 1 }))).toMatchObject(input);
  expect(await send(reminder({ communication: 1 }))).toMatchObject(input);
  expect(await send({ ...reminder(), other: true })).toMatchObject(input);
});

test("refuses a Communication the product didn't declare, or declared without words here", async () => {
  const refused = { status: 422, body: { status: "refused", reason: "communication" } };
  expect(await send(reminder({ communication: "contact-added" }))).toMatchObject(refused);
  expect(await send(reminder({ communication: "nothing-declared" }))).toMatchObject(refused);
  // Declared in the database, but the account site has no words for it.
  expect(
    await send(reminder(), {
      given: { applications: [{ identifier: "calendar", origins: [ORIGIN], communications: [] }], now: 10_000 },
    }),
  ).toMatchObject(refused);
  // Words here, but no longer declared by the product.
  await setUpSubApplication(context.server, {
    identifier: "calendar",
    parentIdentifier: "example",
    rolePrefix: "calendar",
    actions: [],
    roles: [],
  });
  expect(await send(reminder())).toMatchObject(refused);
});

test("refuses an account without an Application Account in the product, whether it exists or not", async () => {
  const refused = { status: 422, body: { status: "refused", reason: "application-account" } };
  const bea = await createTestAccount(context.server.database, "bea");
  expect(await send(reminder({ accountId: bea.accountId }))).toMatchObject(refused);
  expect(await send(reminder({ accountId: "01900000-0000-7000-8000-000000000000" }))).toMatchObject(refused);
  expect(context.communications).toEqual([]);
});

test("refuses values the Communication's schema doesn't take, strictly", async () => {
  const refused = { status: 422, body: { status: "refused", reason: "values" } };
  for (const values of [
    undefined,
    "text",
    { ...VALUES, title: "Dentist" },
    { ...VALUES, startsAt: "2027-01-04T14:00:00+01:00" },
    { ...VALUES, timeZone: "Europe/Nowhere" },
    { ...VALUES, allDay: "false" },
    { ...VALUES, address: "http://development.calendar.example.com/en" },
    { ...VALUES, address: "https://calendar.example.com/en" },
    { ...VALUES, address: `${ORIGIN}/${"a".repeat(2048)}` },
  ])
    expect(await send(reminder({ values }))).toMatchObject(refused);
  expect(context.communications).toEqual([]);
});

test("limits the sendings per Application and per account, telling how long to wait", async () => {
  context.server.limits = {
    ...context.server.limits,
    communicationsPerAccount: { capacity: 1, refillPerSecond: 1 / 60 },
    communicationsPerApplication: { capacity: 2, refillPerSecond: 1 / 30 },
  };
  const join = async (name: string) => {
    const account = await createTestAccount(context.server.database, name);
    await joinTestApplication(context.server.database, { accountId: account.accountId, applicationId: calendarId });
    return account.accountId;
  };
  expect((await send(reminder())).status).toBe(200);
  const perAccount = await send(reminder());
  expect([perAccount.status, perAccount.body, perAccount.headers.get("retry-after")]).toEqual([
    429,
    { status: "refused", reason: "rate-limit", retryAfterSeconds: 60 },
    "60",
  ]);
  // A refused one takes nothing: the Application's second goes, its third waits.
  expect((await send(reminder({ accountId: await join("bea") }))).status).toBe(200);
  const perApplication = await send(reminder({ accountId: await join("carla") }));
  expect([perApplication.status, perApplication.body]).toEqual([
    429,
    { status: "refused", reason: "rate-limit", retryAfterSeconds: 30 },
  ]);
  expect(context.communications).toHaveLength(2);
});

test("is documented for agents: its path and its OpenAPI operation", () => {
  const schema =
    COMMUNICATION_SEND_OPENAPI[COMMUNICATION_SEND_PATH].post.requestBody.content["application/json"].schema;
  expect(schema.properties.channels).toMatchObject({
    type: "object",
    required: ["application", "contacts"],
    additionalProperties: false,
  });
  expect(COMMUNICATION_SEND_PATH).toBe("/api/communication/send");
  expect(Object.keys(COMMUNICATION_SEND_OPENAPI)).toEqual([COMMUNICATION_SEND_PATH]);
  const operation = COMMUNICATION_SEND_OPENAPI[COMMUNICATION_SEND_PATH]!.post;
  expect(operation.operationId).toBe("communication-send");
  expect(operation.security).toEqual([{ applicationAccess: [] }]);
  expect(Object.keys(operation.responses).sort()).toEqual(["200", "400", "401", "403", "405", "422", "429"]);
  expect(operation.requestBody.content["application/json"].schema.required).toEqual([
    "accountId",
    "communication",
    "values",
  ]);
});
