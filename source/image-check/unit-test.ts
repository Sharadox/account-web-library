import { expect, test } from "vitest";
import { checkImage, IMAGE_MAXIMUM_BYTES } from "@sharadox/account-web-library/image-check";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const text = (value: string) => new TextEncoder().encode(value);

test("accepts an image whose bytes are what it says it is, under the size limit", () => {
  expect(checkImage(png, "image/png")).toEqual({ accepted: true, contentType: "image/png", extension: "png" });
  expect(checkImage(png, " Image/PNG; charset=binary")).toEqual({
    accepted: true,
    contentType: "image/png",
    extension: "png",
  });
  expect(checkImage(text('<svg xmlns="http://www.w3.org/2000/svg"/>'), "image/svg+xml")).toEqual({
    accepted: true,
    contentType: "image/svg+xml",
    extension: "svg",
  });
  expect(IMAGE_MAXIMUM_BYTES).toBe(5 * 1024 * 1024);
});

test("refuses nothing, too much, an unknown type, a mismatch and an unsafe SVG", () => {
  expect(checkImage(new Uint8Array(), "image/png")).toEqual({ accepted: false, reason: "empty" });
  expect(checkImage(png, "image/png", { maximumBytes: 5 })).toEqual({ accepted: false, reason: "size" });
  expect(checkImage(new Uint8Array(IMAGE_MAXIMUM_BYTES + 1), "image/png")).toEqual({ accepted: false, reason: "size" });
  expect(checkImage(text("hello"), "text/plain")).toEqual({ accepted: false, reason: "type" });
  expect(checkImage(png, "image/jpeg")).toEqual({ accepted: false, reason: "mismatch" });
  expect(checkImage(text('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'), "image/svg+xml")).toEqual({
    accepted: false,
    reason: "unsafe",
  });
  expect(checkImage(new Uint8Array([...text("<svg>"), 0xff, ...text("</svg>")]), "image/svg+xml")).toEqual({
    accepted: false,
    reason: "unsafe",
  });
});
