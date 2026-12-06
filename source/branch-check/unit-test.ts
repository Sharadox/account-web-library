import { expect, test } from "vitest";
import { isBranchName } from "@sharadox/account-web-library/branch-check";

test.each(["index", "development", "punishment.development", "x.development", "a-b.c-d", "v2"])(
  "accepts %s",
  (name) => {
    expect(isBranchName(name)).toBe(true);
  },
);

test.each(["", "Index", "a..b", ".a", "a.", "a/b", "-a", "a b", "a".repeat(101)])("refuses %j", (name) => {
  expect(isBranchName(name)).toBe(false);
});
