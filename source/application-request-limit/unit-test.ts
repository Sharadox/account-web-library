import { afterEach, beforeEach, expect, test } from "vitest";
import { limitApplicationRequest } from "@sharadox/account-web-library/application-request-limit";
import { createTestServer } from "@sharadox/account-web-library/test-server";
import type { TestServer } from "@sharadox/account-web-library/test-server/type";

let context: TestServer;
beforeEach(async () => (context = await createTestServer()));
afterEach(() => context.close());

test("Applications' requests are limited per address group (an IPv6 /64 is one)", async () => {
  context.server.limits = {
    ...context.server.limits,
    applicationRequestsPerAddress: { capacity: 1, refillPerSecond: 1 / 10 },
  };
  expect((await limitApplicationRequest(context.server, { clientAddress: "2001:db8::1", now: 0 })).allowed).toBe(true);
  expect(await limitApplicationRequest(context.server, { clientAddress: "2001:db8::2", now: 0 })).toMatchObject({
    allowed: false,
    retryAfterSeconds: 10,
  });
  expect((await limitApplicationRequest(context.server, { clientAddress: "203.0.113.7" })).allowed).toBe(true);
});
