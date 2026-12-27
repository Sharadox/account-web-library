import { afterEach, beforeEach, expect, test } from "vitest";
import { prepareAccountSystem } from "@sharadox/account-web-library/account-prepare";
import { resetAccountSystem } from "@sharadox/account-web-library/account-system-reset";
import { createApplicationSecret, verifyApplicationSecret } from "@sharadox/account-web-library/application-secret";
import { handleApplicationTokenRequest } from "@sharadox/account-web-library/application-token-endpoint";
import { readTestApplicationSecrets } from "@sharadox/account-web-library/test-application-secret";
import { prepareTestApplicationSecrets } from "@sharadox/account-web-library/test-application-secret-prepare";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const CALENDAR = "sharadox-calendar-web-application";
const SECRET = "calendar-secret-0123456789abcdefghijklmnop";
const owner = { name: "Ana", identifier: "ana", email: "ana@example.com" };
const seed = {
  owner,
  rules: [],
  subApplications: [
    { identifier: CALENDAR, parentIdentifier: "example", rolePrefix: "calendar", actions: [], roles: [] },
  ],
};
const secrets = readTestApplicationSecrets(JSON.stringify([{ identifier: CALENDAR, secret: SECRET }]));

const calendarId = async () =>
  (
    await context.server.database
      .selectFrom("application")
      .select("id")
      .where("identifier", "=", CALENDAR)
      .executeTakeFirstOrThrow()
  ).id;
const hashes = () => context.server.database.selectFrom("application_secret").selectAll().execute();

/** The token endpoint's client_credentials answer for the calendar with a secret, as the product asks for it. */
const clientCredentials = (secret: string) =>
  handleApplicationTokenRequest(
    context.server,
    new Request("https://development.account.example.com/api/oauth/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${Buffer.from(`${CALENDAR}:${secret}`).toString("base64")}`,
      },
      body: "grant_type=client_credentials",
    }),
    { clientAddress: "203.0.113.7", now: 10_000 },
  );

test("after a reset and the seed, the calendar's client_credentials work with its known secret, and only with it", async () => {
  await prepareAccountSystem(context.server, seed);
  await prepareTestApplicationSecrets(context.server, secrets);
  expect((await resetAccountSystem(context.server)).reset).toBe(true);
  expect(await hashes()).toEqual([]);
  await prepareAccountSystem(context.server, seed);
  expect(await prepareTestApplicationSecrets(context.server, secrets)).toEqual({
    status: "prepared",
    set: [CALENDAR],
    kept: [],
    missing: [],
  });
  const applicationId = await calendarId();
  expect(await verifyApplicationSecret(context.server.database, { applicationId, secret: SECRET })).toBe("valid");
  const [stored] = await hashes();
  expect(stored!.secret_hash).not.toContain(SECRET);
  const accepted = await clientCredentials(SECRET);
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toMatchObject({ access_token: expect.any(String), token_type: "Bearer" });
  const refused = await clientCredentials(`${SECRET}-wrong`);
  expect([refused.status, await refused.json()]).toEqual([401, { error: "invalid_client" }]);
});

test("running it again keeps the secret; another one replaces it; an identifier without an Application is skipped", async () => {
  const prepared = (await prepareAccountSystem(context.server, seed))!;
  await prepareTestApplicationSecrets(context.server, secrets);
  const [first] = await hashes();
  expect(
    await prepareTestApplicationSecrets(context.server, [
      { identifier: CALENDAR.toUpperCase(), secret: SECRET },
      { identifier: "sharadox-unknown-web-application", secret: SECRET },
    ]),
  ).toEqual({
    status: "prepared",
    set: [],
    kept: [CALENDAR.toUpperCase()],
    missing: ["sharadox-unknown-web-application"],
  });
  expect(await hashes()).toEqual([first]);
  // The owner's Application Secret card made another one: the seed puts the known one back.
  const applicationId = await calendarId();
  const made = await createApplicationSecret(context.server.database, {
    actorAccountId: prepared.ownerAccountId,
    applicationId,
  });
  if (!made.created) throw new Error(made.reason);
  expect(await prepareTestApplicationSecrets(context.server, secrets)).toMatchObject({ set: [CALENDAR] });
  expect(await verifyApplicationSecret(context.server.database, { applicationId, secret: SECRET })).toBe("valid");
  expect(await verifyApplicationSecret(context.server.database, { applicationId, secret: made.secret })).toBe(
    "invalid",
  );
});

test("never on production (index)", async () => {
  await prepareAccountSystem(context.server, seed);
  const production = { ...context.server, application: { ...context.server.application, branch: "index" } };
  expect(await prepareTestApplicationSecrets(production, secrets)).toEqual({
    status: "refused",
    reason: "branch-protected",
  });
  expect(await hashes()).toEqual([]);
  expect((await clientCredentials(SECRET)).status).toBe(401);
});
