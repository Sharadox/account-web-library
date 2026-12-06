import { expect, test } from "vitest";
import { isKey } from "@sharadox/account-web-library/key-check";

test.each(["a", "shop", "luis-pires-decor", "post-write2", "a1-b2"])("accepts %s", (key) => {
  expect(isKey(key)).toBe(true);
});

test.each(["", "Shop", "-a", "a-", "a--b", "a_b", "1a", "a b", "a".repeat(101)])("refuses %s", (key) => {
  expect(isKey(key)).toBe(false);
});
