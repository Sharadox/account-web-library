import { afterEach, beforeEach, expect, test } from "vitest";
import { startPasskeyUnlock } from "@sharadox/account-web-library/passkey-unlock-start";
import { verifyPasskeyUnlock } from "@sharadox/account-web-library/passkey-unlock-verify";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("gives the passkey that answered, only for the signed-in account's own; anything else is refused alike", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const bea = await createTestAccount(test_.server.database, "bea");
  const own = await registerTestPasskey(test_.server, ana.accountId);
  const beas = await registerTestPasskey(test_.server, bea.accountId);
  const challenge = async () => {
    const started = await startPasskeyUnlock(test_.server, { accountId: ana.accountId, clientAddress: "192.0.2.1" });
    if (started.status !== "started") throw new Error(started.reason);
    return started.options.challenge;
  };
  const verify = (response: unknown, server = test_.server) =>
    verifyPasskeyUnlock(server, { accountId: ana.accountId, response });
  expect(await verify(own.passkey.authenticate(await challenge()))).toEqual({
    verified: true,
    passkeyId: own.passkeyId,
  });
  expect(await verify(beas.passkey.authenticate(await challenge()))).toEqual({ verified: false });
  expect(await verify({})).toEqual({ verified: false });
  expect(await verify({}, { ...test_.server, relyingParty: undefined })).toEqual({ verified: false });
});
