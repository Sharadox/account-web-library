import { expect, test } from "vitest";
import { sniffImageType } from "@sharadox/account-web-library/image-type";
import { createTestImage } from "@sharadox/account-web-library/test-image";

test.each([
  ["png", "image/png"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["avif", "image/avif"],
  ["svg", "image/svg+xml"],
] as const)("makes a real %s", async (format, contentType) => {
  const bytes = await createTestImage(format);
  expect(sniffImageType(bytes)?.contentType).toBe(contentType);
});

test("an SVG of the size asked for", async () => {
  expect(new TextDecoder().decode(await createTestImage("svg", { width: 3, height: 4 }))).toBe(
    '<svg xmlns="http://www.w3.org/2000/svg" width="3" height="4"><rect width="3" height="4" fill="#123456"/></svg>',
  );
});
