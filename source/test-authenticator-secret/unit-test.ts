import { expect, test, vi } from "vitest";
import { encodeBase32 } from "@sharadox/account-web-library/base-32";
import {
  readTestAuthenticatorSecrets,
  testAuthenticatorCode,
} from "@sharadox/account-web-library/test-authenticator-secret";
import { totpCode } from "@sharadox/account-web-library/totp";

/** RFC 6238's SHA-1 secret, "12345678901234567890". */
const rfcSecret = new TextEncoder().encode("12345678901234567890");
const other = new TextEncoder().encode("abcdefghijabcdefghij");
const list = `ana:${encodeBase32(rfcSecret)}, bea-santos:${encodeBase32(other).toLowerCase()}`;

test("reads each test account's Identifier and secret from one line", () => {
  expect(readTestAuthenticatorSecrets(list)).toEqual([
    { identifier: "ana", secret: rfcSecret },
    { identifier: "bea-santos", secret: other },
  ]);
});

test("nothing set reads as no secrets", () => {
  expect(readTestAuthenticatorSecrets(undefined)).toEqual([]);
  expect(readTestAuthenticatorSecrets("  ")).toEqual([]);
});

test.each([
  ["no separator", "ana"],
  ["no secret", "ana:"],
  ["no identifier", `:${encodeBase32(rfcSecret)}`],
  ["a bad identifier", `Ana Silva:${encodeBase32(rfcSecret)}`],
  ["a secret that is not base 32", "ana:not-base-32!"],
  ["a secret shorter than 80 bits", `ana:${encodeBase32(rfcSecret.subarray(0, 9))}`],
  ["an Identifier twice", `ana:${encodeBase32(rfcSecret)},ana:${encodeBase32(other)}`],
])("refuses %s, never repeating the secret", (_, text) => {
  let message = "";
  try {
    readTestAuthenticatorSecrets(text);
  } catch (error) {
    message = (error as Error).message;
  }
  expect(message).toMatch(/^test authenticator secrets: /);
  expect(message).not.toContain(encodeBase32(rfcSecret));
  expect(message).not.toContain("not-base-32");
});

test("makes a test account's current code from the line, as its Authenticator Application would", () => {
  expect(testAuthenticatorCode(list, "ana", 59_000)).toBe("287082");
  expect(testAuthenticatorCode(list, "BEA-SANTOS", 59_000)).toBe(totpCode(other, 59_000));
  vi.useFakeTimers({ now: 1_111_111_111_000 });
  expect(testAuthenticatorCode(list, "ana")).toBe(totpCode(rfcSecret, 1_111_111_111_000));
  vi.useRealTimers();
});

test("an account without a secret has no code", () => {
  expect(() => testAuthenticatorCode(list, "carla", 0)).toThrow('test authenticator secrets: no secret for "carla"');
});
