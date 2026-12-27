import { afterEach, beforeEach, expect, test } from "vitest";
import { createHash } from "node:crypto";
import { startPasskeyAuthentication } from "@sharadox/account-web-library/passkey-authentication-start";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

const relyingParty = { identifier: "example.com", name: "Example", origins: ["https://example.com"] };

test("asks for any passkey of the relying party (discoverable), the person verified; the challenge names no account", async () => {
  const started = await startPasskeyAuthentication(test_.server, { relyingParty, clientAddress: "192.0.2.1", now: 0 });
  if (!started.started) throw new Error("not started");
  expect(started.options).toMatchObject({ rpId: "example.com", userVerification: "required", allowCredentials: [] });
  expect(started.options.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(await test_.server.database.selectFrom("passkey_challenge").select("challenge_hash").execute()).toEqual([
    { challenge_hash: createHash("sha256").update(started.options.challenge).digest("hex") },
  ]);
  expect(await test_.server.database.selectFrom("passkey_challenge_account").select("id").execute()).toEqual([]);
});

test("each address group may start only so many (the server's passkeyAuthenticationsPerAddress), then waits", async () => {
  const server = {
    ...test_.server,
    limits: { passkeyAuthenticationsPerAddress: { capacity: 2, refillPerSecond: 1 / 60 } },
  };
  const start = (clientAddress: string) => startPasskeyAuthentication(server, { relyingParty, clientAddress, now: 0 });
  expect(await start("2001:db8::1")).toMatchObject({ started: true });
  expect(await start("2001:db8::2")).toMatchObject({ started: true });
  expect(await start("2001:db8::3")).toEqual({ started: false, reason: "rate-limit", retryAfterSeconds: 60 });
  expect(await start("192.0.2.1")).toMatchObject({ started: true });
});

test("with credential ids, only those passkeys may answer", async () => {
  const started = await startPasskeyAuthentication(test_.server, {
    relyingParty,
    clientAddress: "192.0.2.1",
    credentialIdentifiers: ["AAAA"],
    now: 0,
  });
  if (!started.started) throw new Error("not started");
  expect(started.options.allowCredentials).toEqual([{ id: "AAAA", type: "public-key" }]);
});
