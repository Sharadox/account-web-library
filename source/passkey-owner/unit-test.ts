import { afterEach, beforeEach, expect, test } from "vitest";
import { readOwnPasskey } from "@sharadox/account-web-library/passkey-owner";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { registerTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("finds a passkey only for its own account, saying whether it gives PRF", async () => {
  const { database } = test_.server;
  const ana = await createTestAccount(database, "Ana");
  const bea = await createTestAccount(database, "Bea");
  const withPrf = await registerTestPasskey(test_.server, ana.accountId);
  const without = await registerTestPasskey(test_.server, ana.accountId, { prf: false });
  expect(await readOwnPasskey(database, { accountId: ana.accountId, passkeyId: withPrf.passkeyId })).toEqual({
    prf: true,
  });
  expect(await readOwnPasskey(database, { accountId: ana.accountId, passkeyId: without.passkeyId })).toEqual({
    prf: false,
  });
  expect(await readOwnPasskey(database, { accountId: bea.accountId, passkeyId: withPrf.passkeyId })).toBeUndefined();
  expect(await readOwnPasskey(database, { accountId: ana.accountId, passkeyId: "not an id" })).toBeUndefined();
});
