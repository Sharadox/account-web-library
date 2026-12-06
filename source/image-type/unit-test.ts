import { expect, test } from "vitest";
import { sniffImageType } from "@sharadox/account-web-library/image-type";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);
const ascii = (value: string) => [...value].map((character) => character.charCodeAt(0));

test("knows PNG, JPEG, GIF, WebP and AVIF by their first bytes", () => {
  expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toEqual({
    contentType: "image/png",
    extension: "png",
  });
  expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toEqual({ contentType: "image/jpeg", extension: "jpg" });
  expect(sniffImageType(text("GIF89a…"))).toEqual({ contentType: "image/gif", extension: "gif" });
  expect(sniffImageType(text("GIF87a…"))).toEqual({ contentType: "image/gif", extension: "gif" });
  expect(sniffImageType(bytes(...ascii("RIFF"), 1, 2, 3, 4, ...ascii("WEBPVP8 ")))).toEqual({
    contentType: "image/webp",
    extension: "webp",
  });
  expect(sniffImageType(bytes(0, 0, 0, 0x1c, ...ascii("ftypavif"), 0, 0, 0, 0))).toEqual({
    contentType: "image/avif",
    extension: "avif",
  });
  expect(sniffImageType(bytes(0, 0, 0, 0x1c, ...ascii("ftypavis")))).toEqual({
    contentType: "image/avif",
    extension: "avif",
  });
  // An AVIF brand listed among the compatible ones.
  expect(sniffImageType(bytes(0, 0, 0, 0x18, ...ascii("ftypmif1"), 0, 0, 0, 0, ...ascii("miafavif")))).toEqual({
    contentType: "image/avif",
    extension: "avif",
  });
});

test("knows SVG text by its root, after a byte order mark, an XML declaration, comments and spaces", () => {
  const svg = { contentType: "image/svg+xml", extension: "svg" };
  expect(sniffImageType(text('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toEqual(svg);
  expect(sniffImageType(text('﻿ <?xml version="1.0"?>\n<!-- made by hand -->\n<svg>'))).toEqual(svg);
  expect(sniffImageType(text("<svg\n viewBox='0 0 1 1'>"))).toEqual(svg);
});

test("anything else is unknown", () => {
  expect(sniffImageType(bytes())).toBeUndefined();
  expect(sniffImageType(text("<html><svg>"))).toBeUndefined();
  expect(sniffImageType(text("<svgx>"))).toBeUndefined();
  expect(sniffImageType(text("<?xml version='1.0'"))).toBeUndefined();
  expect(sniffImageType(text("<!-- never closed"))).toBeUndefined();
  expect(sniffImageType(text("RIFF1234WAVE"))).toBeUndefined();
  expect(sniffImageType(bytes(0, 0, 0, 0x18, ...ascii("ftypmp42"), 0, 0, 0, 0, ...ascii("isom")))).toBeUndefined();
  expect(sniffImageType(bytes(0, 0, 0, 0x08, ...ascii("ftyp")))).toBeUndefined();
  expect(sniffImageType(bytes(0xff, 0xfe, 0x00))).toBeUndefined();
});
