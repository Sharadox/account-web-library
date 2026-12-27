import { afterEach, beforeEach, expect, test } from "vitest";
import { startPasskeyUnlock } from "@sharadox/account-web-library/passkey-unlock-start";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("only the account's own passkeys (or the one named) may answer; refused without passkeys or past the limit", async () => {
  const ana = await createTestAccount(test_.server.database, "ana");
  const bea = await createTestAccount(test_.server.database, "bea");
  const first = await registerTestPasskey(test_.server, ana.accountId);
  const second = await registerTestPasskey(test_.server, ana.accountId);
  await registerTestPasskey(test_.server, bea.accountId);
  const start = (input: { accountId: string; passkeyId?: string }, server = test_.server) =>
    startPasskeyUnlock(server, { ...input, clientAddress: "192.0.2.1", now: 0 });
  const every = await start({ accountId: ana.accountId });
  if (every.status !== "started") throw new Error(every.reason);
  expect(every.options.allowCredentials!.map(({ id }) => id).sort()).toEqual(
    [first.passkey.credentialIdentifier, second.passkey.credentialIdentifier].sort(),
  );
  const one = await start({ accountId: ana.accountId, passkeyId: second.passkeyId });
  if (one.status !== "started") throw new Error(one.reason);
  expect(one.options.allowCredentials!.map(({ id }) => id)).toEqual([second.passkey.credentialIdentifier]);
  const carla = await createTestAccount(test_.server.database, "carla");
  expect(await start({ accountId: carla.accountId })).toEqual({ status: "refused", reason: "passkey" });
  expect(await start({ accountId: ana.accountId }, { ...test_.server, relyingParty: undefined })).toEqual({
    status: "refused",
    reason: "passkey",
  });
  const limited = {
    ...test_.server,
    limits: { passkeyAuthenticationsPerAddress: { capacity: 0.5, refillPerSecond: 1 / 60 } },
  };
  expect(await start({ accountId: ana.accountId }, limited)).toMatchObject({ status: "refused", reason: "rate-limit" });
});
