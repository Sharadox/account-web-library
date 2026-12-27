import { expect, test } from "vitest";
import { TEST_RELYING_PARTY } from "@sharadox/account-web-library/test-passkey";
import { createTestServer, TEST_SECRET } from "@sharadox/account-web-library/test-server";

test("a server in memory that keeps what it sends", async () => {
  const { server, codes, communications, close } = await createTestServer();
  await server.emailChannel.send({ address: "a@example.com", code: "1", language: "en", expiresAt: new Date(0) });
  await server.emailChannel.communicate({
    address: "a@example.com",
    language: "en",
    content: { type: "contact-added", address: "b@example.com" },
  });
  expect(codes).toHaveLength(1);
  expect(communications).toHaveLength(1);
  expect(server.secret).toBe(TEST_SECRET);
  expect(server.relyingParty).toEqual(TEST_RELYING_PARTY);
  expect(await server.database.selectFrom("account").selectAll().execute()).toEqual([]);
  await close();
});
