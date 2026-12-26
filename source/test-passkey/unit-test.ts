import { afterEach, beforeEach, expect, test } from "vitest";
import {
  TEST_RELYING_PARTY,
  createTestPasskey,
  encodeCbor,
  registerTestPasskey,
} from "@sharadox/account-web-library/test-passkey";
import { createTestAccount } from "@sharadox/account-web-library/test-account";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("encodes CBOR as RFC 8949 says: integers, text, bytes and maps", () => {
  expect([...encodeCbor(0)]).toEqual([0x00]);
  expect([...encodeCbor(23)]).toEqual([0x17]);
  expect([...encodeCbor(24)]).toEqual([0x18, 24]);
  expect([...encodeCbor(-1)]).toEqual([0x20]);
  expect([...encodeCbor(-7)]).toEqual([0x26]);
  expect([...encodeCbor("fmt")]).toEqual([0x63, 0x66, 0x6d, 0x74]);
  expect([...encodeCbor(new Uint8Array(300)).slice(0, 3)]).toEqual([0x59, 1, 44]);
  expect([...encodeCbor(new Map([[1, 2]]))]).toEqual([0xa1, 0x01, 0x02]);
});

test("its answers are the WebAuthn shapes, counting up, with what the options ask", () => {
  const passkey = createTestPasskey();
  const elsewhere = passkey.authenticate("challenge", { relyingPartyIdentifier: "other.example.org" });
  expect(Buffer.from(elsewhere.response.authenticatorData, "base64url").subarray(0, 32)).not.toEqual(
    Buffer.from(passkey.authenticate("challenge").response.authenticatorData, "base64url").subarray(0, 32),
  );
  expect(passkey.credentialIdentifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const registration = passkey.register("challenge", { transports: ["usb"], prf: { enabled: true } });
  expect(registration).toMatchObject({
    id: passkey.credentialIdentifier,
    type: "public-key",
    response: { transports: ["usb"] },
    clientExtensionResults: { prf: { enabled: true } },
  });
  const data = JSON.parse(Buffer.from(registration.response.clientDataJSON, "base64url").toString());
  expect(data).toEqual({
    type: "webauthn.create",
    challenge: "challenge",
    origin: "https://example.com",
    crossOrigin: false,
  });
  const counter = (response: ReturnType<typeof passkey.authenticate>) =>
    Buffer.from(response.response.authenticatorData, "base64url").readUInt32BE(33);
  expect(counter(passkey.authenticate("one"))).toBe(3);
  expect(counter(passkey.authenticate("two", { signCount: 70_000 }))).toBe(70_000);
  expect(counter(passkey.authenticate("three"))).toBe(5);
});

test("registers a test passkey for real, and says why when it can't", async () => {
  const ana = await createTestAccount(test_.server.database, "Ana");
  expect(TEST_RELYING_PARTY.identifier).toBe("example.com");
  const registered = await registerTestPasskey(test_.server, ana.accountId);
  expect(registered).toMatchObject({ authenticationMethodId: expect.any(String), passkeyId: expect.any(String) });
  await expect(
    registerTestPasskey(test_.server, ana.accountId, { origin: "https://evil.example.org" }),
  ).rejects.toThrow("test passkey not registered: invalid");
});
