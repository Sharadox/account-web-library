import { afterEach, beforeEach, expect, test } from "vitest";
import { listPasskeys } from "@sharadox/account-web-library/passkey-list";
import { startPasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-start";
import { completePasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-complete";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestPasskey } from "@sharadox/account-web-library/test-passkey";
import type { TestPasskeyOptions } from "@sharadox/account-web-library/test-passkey/type";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const relyingParty = { identifier: "example.com", name: "Example", origins: ["https://example.com"] };

const register = async (accountId: string, options: TestPasskeyOptions, now: number, required = false) => {
  const { challenge } = await startPasskeyRegistration(test_.server, { accountId, relyingParty, now });
  const added = await completePasskeyRegistration(test_.server, {
    accountId,
    relyingParty,
    response: createTestPasskey().register(challenge, options),
    required,
    now,
  });
  if (!added.added) throw new Error("not added");
  return added;
};

test("lists the account's passkeys, newest first, a page at a time, with PRF, transports and Required", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana");
  const bea = await createTestAccount(test_.server.database, "Bea");
  const old = await register(ana.accountId, { transports: ["usb"] }, 1_000, true);
  const recent = await register(ana.accountId, { prf: { enabled: true }, transports: ["internal", "hybrid"] }, 2_000);
  await register(bea.accountId, {}, 3_000);
  const first = await listPasskeys(test_.server.database, { accountId: ana.accountId, limit: 1 });
  expect(first.items).toEqual([
    {
      authenticationMethodId: recent.authenticationMethodId,
      passkeyId: recent.passkeyId,
      createdAt: new Date(2_000),
      prf: true,
      required: false,
      transports: ["hybrid", "internal"],
    },
  ]);
  const second = await listPasskeys(test_.server.database, { accountId: ana.accountId, cursor: first.nextCursor });
  expect(second).toEqual({
    items: [
      {
        authenticationMethodId: old.authenticationMethodId,
        passkeyId: old.passkeyId,
        createdAt: new Date(1_000),
        prf: false,
        required: true,
        transports: ["usb"],
      },
    ],
    nextCursor: null,
  });
});
