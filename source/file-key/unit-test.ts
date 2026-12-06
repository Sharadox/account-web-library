import { expect, test } from "vitest";
import { fileKey } from "@sharadox/account-web-library/file-key";

test("an object's key: application, branch, area, the file's id and extension", () => {
  expect(
    fileKey({
      applicationKey: "luis-pires-decor",
      environment: "development",
      area: "account/avatar",
      fileId: "0193a1b2-0000-7000-8000-000000000000",
      extension: "svg",
    }),
  ).toBe("luis-pires-decor/development/account/avatar/0193a1b2-0000-7000-8000-000000000000.svg");
});
