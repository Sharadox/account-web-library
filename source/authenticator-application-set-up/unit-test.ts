import { TEST_FIELD_KEYRING as keyring } from "@sharadox/account-web-library/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { decodeBase32 } from "@sharadox/account-web-library/base-32";
import {
  confirmAuthenticatorApplication,
  startAuthenticatorApplication,
} from "@sharadox/account-web-library/authenticator-application-set-up";
import { listAuthenticationMethods } from "@sharadox/account-web-library/authentication-method";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { totpCode } from "@sharadox/account-web-library/totp";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("a new secret to scan or type, kept nowhere until a right code turns it on", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const setup = await startAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    issuer: "Luis Pires Decor",
    now: 0,
  });
  expect(setup.uri).toMatch(/^otpauth:\/\/totp\/Luis%20Pires%20Decor:ana\?secret=/);
  expect(setup.secret).toMatch(/^[A-Z2-7]+$/);
  expect(await test_.server.database.selectFrom("authenticator_application").select("id").execute()).toEqual([]);
  const secret = decodeBase32(setup.secret);
  expect(
    await confirmAuthenticatorApplication(test_.server, {
      accountId: ana.accountId,
      ticket: setup.ticket,
      code: "000000",
      now: 0,
    }),
  ).toEqual({ added: false, reason: "incorrect" });
  const added = await confirmAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    ticket: setup.ticket,
    code: totpCode(secret, 0),
    required: true,
    now: 0,
  });
  expect(added).toEqual({ added: true, authenticationMethodId: expect.any(String) });
  const methods = (await listAuthenticationMethods(test_.server.database, { keyring, accountId: ana.accountId })).items;
  expect(methods.find(({ type }) => type === "authenticator-application")).toMatchObject({
    type: "authenticator-application",
    required: true,
  });
  const row = await test_.server.database.selectFrom("authenticator_application").selectAll().executeTakeFirstOrThrow();
  expect(row.secret_ciphertext).not.toContain(setup.secret);
  expect(row.last_used_step).toBe(0);
});

test("a ticket works only for its account, intact and in time", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const bea = await createTestAccount(test_.server.database, "bea");
  const setup = await startAuthenticatorApplication(test_.server, { accountId: ana.accountId, issuer: "Example" });
  const code = totpCode(decodeBase32(setup.secret), Date.now());
  expect(
    await confirmAuthenticatorApplication(test_.server, { accountId: bea.accountId, ticket: setup.ticket, code }),
  ).toEqual({
    added: false,
    reason: "ticket",
  });
  expect(await confirmAuthenticatorApplication(test_.server, { accountId: ana.accountId, ticket: "x", code })).toEqual({
    added: false,
    reason: "ticket",
  });
  expect(
    (await confirmAuthenticatorApplication(test_.server, { accountId: ana.accountId, ticket: setup.ticket, code }))
      .added,
  ).toBe(true);
  await expect(
    startAuthenticatorApplication(test_.server, {
      accountId: "00000000-0000-7000-8000-000000000000",
      issuer: "Example",
    }),
  ).rejects.toThrow();
});
