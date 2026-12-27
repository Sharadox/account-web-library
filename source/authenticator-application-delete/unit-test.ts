import { afterEach, beforeEach, expect, test } from "vitest";
import { decodeBase32 } from "@sharadox/account-web-library/base-32";
import {
  confirmAuthenticatorApplication,
  startAuthenticatorApplication,
} from "@sharadox/account-web-library/authenticator-application-set-up";
import { removeAuthenticatorApplication } from "@sharadox/account-web-library/authenticator-application-delete";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";
import { totpCode } from "@sharadox/account-web-library/totp";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("removes the account's Authenticator Application; never a Contact method or another account's", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const bea = await createTestAccount(test_.server.database, "bea");
  const setup = await startAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    issuer: "Example",
    now: 0,
  });
  const added = await confirmAuthenticatorApplication(test_.server, {
    accountId: ana.accountId,
    ticket: setup.ticket,
    code: totpCode(decodeBase32(setup.secret), 0),
    now: 0,
  });
  const id = added.added ? added.authenticationMethodId : "";
  const remove = (accountId: string, authenticationMethodId: string) =>
    removeAuthenticatorApplication(test_.server.database, { accountId, authenticationMethodId });
  expect(await remove(bea.accountId, id)).toEqual({ removed: false });
  expect(await remove(ana.accountId, ana.authenticationMethodId)).toEqual({ removed: false });
  expect(await remove(ana.accountId, id)).toEqual({ removed: true });
  expect(await test_.server.database.selectFrom("authenticator_application").select("id").execute()).toEqual([]);
  expect(await test_.server.database.selectFrom("device_authentication_method").select("id").execute()).toEqual([]);
});

test("never removes a passkey", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const { authenticationMethodId } = await registerTestPasskey(test_.server, ana.accountId);
  expect(
    await removeAuthenticatorApplication(test_.server.database, { accountId: ana.accountId, authenticationMethodId }),
  ).toEqual({ removed: false });
  expect(await test_.server.database.selectFrom("passkey").select("id").execute()).toHaveLength(1);
});
