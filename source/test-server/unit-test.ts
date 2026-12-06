import { expect, test } from "vitest";
import { createTestServer, TEST_SECRET } from "@sharadox/account-web-library/test-server";

test("a server in memory that keeps what it sends", async () => {
  const { server, codes, notices, close } = await createTestServer();
  await server.emailChannel.send({ address: "a@example.com", code: "1", language: "en", expiresAt: new Date(0) });
  await server.emailChannel.notify({
    address: "a@example.com",
    language: "en",
    notice: { kind: "contact-added", address: "b@example.com" },
  });
  expect(codes).toHaveLength(1);
  expect(notices).toHaveLength(1);
  expect(server.secret).toBe(TEST_SECRET);
  expect(await server.database.selectFrom("account").selectAll().execute()).toEqual([]);
  await close();
});
