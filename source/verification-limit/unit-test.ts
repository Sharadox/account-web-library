import { afterEach, beforeEach, expect, test } from "vitest";
import { limitVerification } from "@sharadox/account-web-library/verification-limit";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let test_: TestServer;
beforeEach(async () => (test_ = await createTestServer()));
afterEach(() => test_.close());

test("codes typed from one address group are limited", async () => {
  const server = { ...test_.server, limits: { verificationsPerAddress: { capacity: 2, refillPerSecond: 1 / 30 } } };
  expect(await limitVerification(server, { clientAddress: "203.0.113.7", now: 0 })).toEqual({
    allowed: true,
    retryAfterSeconds: 0,
  });
  await limitVerification(server, { clientAddress: "203.0.113.7", now: 0 });
  expect(await limitVerification(server, { clientAddress: "203.0.113.7", now: 0 })).toEqual({
    allowed: false,
    retryAfterSeconds: 30,
  });
  expect((await limitVerification(server, { clientAddress: "198.51.100.1" })).allowed).toBe(true);
});
