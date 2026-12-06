import { expect, test } from "vitest";
import { fileKey, fileKeyPrefix } from "@sharadox/account-web-library/file-key";

test("an object's key in the application's bucket: branch, area, thing, the file's id and extension", () => {
  expect(
    fileKey({
      branch: "punishment.development",
      area: "account",
      thing: "avatar",
      fileId: "0193a1b2-0000-7000-8000-000000000000",
      extension: "svg",
    }),
  ).toBe("punishment.development/account/avatar/0193a1b2-0000-7000-8000-000000000000.svg");
});

test("a branch's prefix, only for a valid branch name", () => {
  expect(fileKeyPrefix("index")).toBe("index/");
  expect(() => fileKeyPrefix("../index")).toThrow("not a branch name");
});
