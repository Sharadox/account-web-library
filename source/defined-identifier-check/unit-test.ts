import { expect, test } from "vitest";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";

test.each(["a", "Shop", "Write Posts", "post_write.2", "Ação", "x".repeat(100)])("accepts %s", (identifier) => {
  expect(isDefinedIdentifier(identifier)).toBe(true);
});

test.each(["", " shop", "shop ", "a\tb", "a\nb", "a\u0000b", "x".repeat(101)])("refuses %j", (identifier) => {
  expect(isDefinedIdentifier(identifier)).toBe(false);
});
