import { afterEach, beforeEach, expect, test } from "vitest";
import { createHash } from "node:crypto";
import { passkeyUserHandle, startPasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-start";
import { completePasskeyRegistration } from "@sharadox/account-web-library/passkey-registration-complete";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestPasskey } from "@sharadox/account-web-library/test-passkey";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const relyingParty = { identifier: "example.com", name: "Example", origins: ["https://example.com"] };

test("asks for a discoverable, user-verified passkey with PRF, for the signed-in account under the relying party", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana");
  const options = await startPasskeyRegistration(test_.server, { accountId: ana.accountId, relyingParty, now: 0 });
  expect(options).toMatchObject({
    rp: { id: "example.com", name: "Example" },
    user: { name: "Ana", displayName: "Ana", id: passkeyUserHandle(test_.server.secret, ana.accountId) },
    attestation: "none",
    authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
    extensions: { prf: {} },
    excludeCredentials: [],
  });
  // The algorithms are the library's own list, never a dependency's default.
  expect(options.pubKeyCredParams).toEqual(
    [-48, -49, -50, -8, -7, -35, -257].map((alg) => ({ alg, type: "public-key" })),
  );
  const stored = await test_.server.database
    .selectFrom("passkey_challenge")
    .innerJoin("passkey_challenge_account", "passkey_challenge_account.passkey_challenge_id", "passkey_challenge.id")
    .select(["challenge_hash", "account_id", "expires_at"])
    .execute();
  expect(stored).toEqual([
    {
      challenge_hash: createHash("sha256").update(options.challenge).digest("hex"),
      account_id: ana.accountId,
      expires_at: new Date(300_000),
    },
  ]);
});

test("the user handle is opaque and the same for every passkey of an account, another for another account", () => {
  const one = passkeyUserHandle(
    "a-root-secret-of-at-least-thirty-two-characters",
    "0190a000-0000-7000-8000-000000000001",
  );
  expect(one).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(
    passkeyUserHandle("a-root-secret-of-at-least-thirty-two-characters", "0190a000-0000-7000-8000-000000000001"),
  ).toBe(one);
  expect(
    passkeyUserHandle("a-root-secret-of-at-least-thirty-two-characters", "0190a000-0000-7000-8000-000000000002"),
  ).not.toBe(one);
  expect(one).not.toContain("0190a000");
});

test("excludes the account's own passkeys, so an authenticator isn't registered twice", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana");
  const passkey = createTestPasskey();
  const first = await startPasskeyRegistration(test_.server, { accountId: ana.accountId, relyingParty, now: 0 });
  await completePasskeyRegistration(test_.server, {
    accountId: ana.accountId,
    relyingParty,
    response: passkey.register(first.challenge, { transports: ["internal", "hybrid"] }),
    now: 0,
  });
  const second = await startPasskeyRegistration(test_.server, { accountId: ana.accountId, relyingParty, now: 0 });
  expect(second.excludeCredentials).toEqual([
    { id: passkey.credentialIdentifier, type: "public-key", transports: ["hybrid", "internal"] },
  ]);
  const bea = await createTestAccount(test_.server.database, "Bea");
  expect(
    (await startPasskeyRegistration(test_.server, { accountId: bea.accountId, relyingParty, now: 0 }))
      .excludeCredentials,
  ).toEqual([]);
});

test("refuses an account that isn't there", async () => {
  await expect(
    startPasskeyRegistration(test_.server, {
      accountId: "0190a000-0000-7000-8000-000000000001",
      relyingParty,
    }),
  ).rejects.toThrow("no account");
});
