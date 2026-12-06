import { afterEach, beforeEach, expect, test } from "vitest";
import { decodeBase32 } from "@sharadox/account-web-library/base-32";
import {
  confirmAuthenticatorApplication,
  startAuthenticatorApplication,
} from "@sharadox/account-web-library/authenticator-application-setup";
import { verifyAuthenticatorApplication } from "@sharadox/account-web-library/authenticator-application-verification";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { totpCode } from "@sharadox/account-web-library/totp";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("a right code from the account's Authenticator Application works once", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const setup = await startAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    issuer: "Example",
    now: 0,
  });
  const secret = decodeBase32(setup.secret);
  const added = await confirmAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    ticket: setup.ticket,
    code: totpCode(secret, 0),
    now: 0,
  });
  if (!added.added) throw new Error(added.reason);
  const id = added.authenticationMethodId;
  const verify = (code: string, now: number, accountId = ana.accountId) =>
    verifyAuthenticatorApplication(test_.server, { accountId, authenticationMethodId: id, code, now });
  expect(await verify(totpCode(secret, 0), 0)).toEqual({ valid: false });
  expect(await verify(totpCode(secret, 60_000), 60_000)).toEqual({ valid: true });
  expect(await verify(totpCode(secret, 60_000), 60_000)).toEqual({ valid: false });
  expect(await verify("12 34 56", 120_000)).toMatchObject({ valid: expect.any(Boolean) });
  expect(await verify(totpCode(secret, 200_000), 200_000, "00000000-0000-7000-8000-000000000000")).toEqual({
    valid: false,
  });
  expect(
    await verifyAuthenticatorApplication(test_.server, {
      accountId: ana.accountId,
      authenticationMethodId: id,
      code: totpCode(secret, Date.now()),
    }),
  ).toEqual({ valid: true });
});
