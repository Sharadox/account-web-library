import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { listAuthenticationMethods } from "@sharadox/account-web-library/authentication-method";
import { verifyAuthenticatorApplication } from "@sharadox/account-web-library/authenticator-application-verify";
import { prepareTestAuthenticators } from "@sharadox/account-web-library/test-authenticator-prepare";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { totpCode } from "@sharadox/account-web-library/totp";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

const anaSecret = new TextEncoder().encode("12345678901234567890");
const beaSecret = new TextEncoder().encode("abcdefghijabcdefghij");
const authenticators = async (accountId: string) =>
  (await listAuthenticationMethods(context.server.database, { keyring, accountId })).items.filter(
    ({ type }) => type === "authenticator-application",
  );

test("gives each test account an Authenticator Application with its secret, not Required, whose codes sign it in", async () => {
  const ana = await createTestAccount(context.server.database, "ana");
  expect(await prepareTestAuthenticators(context.server, [{ identifier: "Ana", secret: anaSecret }])).toEqual({
    status: "prepared",
    added: ["Ana"],
    kept: [],
    missing: [],
  });
  const [method] = await authenticators(ana.accountId);
  expect(method).toMatchObject({ type: "authenticator-application", required: false });
  const now = 1_111_111_111_000;
  const verify = (code: string) =>
    verifyAuthenticatorApplication(context.server, {
      accountId: ana.accountId,
      authenticationMethodId: method!.id,
      code,
      now,
    });
  expect(await verify(totpCode(anaSecret, now))).toEqual({ valid: true });
  expect(await verify(totpCode(anaSecret, now))).toEqual({ valid: false });
  const row = await context.server.database
    .selectFrom("authenticator_application")
    .selectAll()
    .executeTakeFirstOrThrow();
  expect(row.secret_ciphertext).not.toContain(Buffer.from(anaSecret).toString("base64url"));
});

test("running it again changes nothing; a changed secret adds the new one; unknown Identifiers are skipped", async () => {
  const ana = await createTestAccount(context.server.database, "ana");
  const bea = await createTestAccount(context.server.database, "bea");
  await prepareTestAuthenticators(context.server, [{ identifier: "ana", secret: anaSecret }]);
  expect(
    await prepareTestAuthenticators(context.server, [
      { identifier: "ana", secret: anaSecret },
      { identifier: "bea", secret: beaSecret },
      { identifier: "carla", secret: beaSecret },
    ]),
  ).toEqual({ status: "prepared", added: ["bea"], kept: ["ana"], missing: ["carla"] });
  expect(await authenticators(ana.accountId)).toHaveLength(1);
  expect(await authenticators(bea.accountId)).toHaveLength(1);
  expect(await prepareTestAuthenticators(context.server, [{ identifier: "bea", secret: anaSecret }])).toEqual({
    status: "prepared",
    added: ["bea"],
    kept: [],
    missing: [],
  });
  expect(await authenticators(bea.accountId)).toHaveLength(2);
});

test("never on production (index)", async () => {
  await createTestAccount(context.server.database, "ana");
  const production = { ...context.server, application: { ...context.server.application, branch: "index" } };
  expect(await prepareTestAuthenticators(production, [{ identifier: "ana", secret: anaSecret }])).toEqual({
    status: "refused",
    reason: "branch-protected",
  });
  expect(await context.server.database.selectFrom("authenticator_application").select("id").execute()).toEqual([]);
});
