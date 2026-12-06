import { expect, test } from "vitest";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

test("a UUID's shape, in either case; anything else is refused", () => {
  expect(isUuid("0193a1b2-0000-7000-8000-000000000000")).toBe(true);
  expect(isUuid("0193A1B2-0000-7000-8000-00000000000F")).toBe(true);
  expect(isUuid("not-an-id")).toBe(false);
  expect(isUuid("0193a1b2-0000-7000-8000-0000000000000")).toBe(false);
});
