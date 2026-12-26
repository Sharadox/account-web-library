import { expect, test } from "vitest";
import { normalizeEmail } from "@sharadox/account-web-library/email-address";

test("an Email is stored trimmed and lowercase, so one address is one Contact", () => {
  expect(normalizeEmail("  Luis.Pires@Example.COM ")).toBe("luis.pires@example.com");
});

test("refuses text that isn't an email address, or longer than 320 characters", () => {
  expect(() => normalizeEmail("not an address")).toThrow("not an email address");
  expect(() => normalizeEmail("a@b@c")).toThrow("not an email address");
  expect(() => normalizeEmail(`${"a".repeat(315)}@b.com`)).toThrow("not an email address");
});
