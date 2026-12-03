import { afterEach, beforeEach, expect, test } from "vitest";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { readLogoutRequest } from "@sharadox/account-web-library/logout-request";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";
import { createTestClient } from "@sharadox/account-web-library/test-client";

let memory: MemoryDatabase<AccountDatabase>;
beforeEach(async () => {
  memory = await createTestAccountDatabase();
  await createTestClient(memory.database);
});
afterEach(() => memory.close());

const read = (fields: Record<string, string>) => readLogoutRequest(memory.database, new URLSearchParams(fields));
const right = { client_id: "platform", post_logout_redirect_uri: "https://platform.example.com/" };

test("says which client asks, and where to go afterwards", async () => {
  expect(await read(right)).toEqual({
    client: { key: "platform", name: "Platform" },
    address: "https://platform.example.com/",
  });
  expect(await read({ ...right, state: "a b&c" })).toMatchObject({
    address: "https://platform.example.com/?state=a+b%26c",
  });
});

test("goes nowhere that isn't the client's own address", async () => {
  for (const change of [
    { post_logout_redirect_uri: "https://evil.example.com/" },
    { post_logout_redirect_uri: "https://platform.example.com/callback" },
    { post_logout_redirect_uri: "https://platform.example.com" },
    { client_id: "nobody" },
    { state: "s".repeat(501) },
  ] as Record<string, string>[])
    expect((await read({ ...right, ...change })).address).toBeNull();
  expect(await read({})).toEqual({ client: null, address: null });
  expect(await read({ client_id: "platform" })).toEqual({
    client: { key: "platform", name: "Platform" },
    address: null,
  });
  const twice = new URLSearchParams(right);
  twice.append("post_logout_redirect_uri", "https://evil.example.com/");
  expect((await readLogoutRequest(memory.database, twice)).address).toBeNull();
});
