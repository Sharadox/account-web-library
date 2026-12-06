import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { createAccessToken, hashAccessToken } from "@sharadox/account-web-library/access-token";

test("an Access token is 256 random bits in base64url, stored as its SHA-256", () => {
  const { token, hash } = createAccessToken();
  expect(token).toMatch(/^[\w-]{43}$/);
  expect(hash).toBe(createHash("sha256").update(token).digest("base64url"));
  expect(hashAccessToken(token)).toBe(hash);
  expect(createAccessToken().token).not.toBe(token);
});
