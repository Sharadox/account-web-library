import { afterEach, beforeEach, expect, test } from "vitest";
import {
  PASSKEY_TRANSPORTS,
  addPasskeyTransports,
  readPasskeyTransports,
} from "@sharadox/account-web-library/passkey-transport";
import { startPasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-start";
import { completePasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-complete";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const relyingParty = { identifier: "example.com", name: "Example", origins: ["https://example.com"] };

test("WebAuthn's transports, each a presence table, read back in order; unknown ones are left out", async () => {
  expect(PASSKEY_TRANSPORTS).toEqual(["ble", "cable", "hybrid", "internal", "nfc", "smart-card", "usb"]);
  const ana = await createTestAccount(test_.server.database, "Ana");
  const passkeyIds: string[] = [];
  for (const transports of [[], ["internal"]]) {
    const { challenge } = await startPasskeyRegistration(test_.server, { accountId: ana.accountId, relyingParty });
    const added = await completePasskeyRegistration(test_.server, {
      accountId: ana.accountId,
      relyingParty,
      response: createTestPasskey().register(challenge, { transports }),
    });
    if (!added.added) throw new Error("not added");
    passkeyIds.push(added.passkeyId);
  }
  const [bare, internal] = passkeyIds as [string, string];
  await addPasskeyTransports(test_.server.database, bare, ["usb", "smart-card", "nfc", "pigeon", "usb"]);
  const read = await readPasskeyTransports(test_.server.database, passkeyIds);
  expect(Object.fromEntries(read)).toEqual({ [bare]: ["nfc", "smart-card", "usb"], [internal]: ["internal"] });
  expect(await readPasskeyTransports(test_.server.database, [])).toEqual(new Map());
});
