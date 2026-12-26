import { expect, test } from "vitest";
import { isIndexRole } from "@sharadox/account-web-library/role-index-check";

test("a Role is the Index Role when the server says so, else when it is the server's Application's `index`", () => {
  expect(isIndexRole({ identifier: "platform-index", index: true })).toBe(true);
  expect(isIndexRole({ identifier: "index", index: false })).toBe(false);
  expect(isIndexRole({ identifier: "Index" })).toBe(true);
  expect(isIndexRole({ identifier: "staff" })).toBe(false);
});
