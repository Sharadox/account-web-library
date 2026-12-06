import { crc32 } from "node:zlib";
import { expect, test } from "vitest";
import { findImageEnd } from "@sharadox/account-web-library/image-end";
import { createTestImage } from "@sharadox/account-web-library/test-image";

const join = (...parts: (Uint8Array | number[])[]) => new Uint8Array(parts.flatMap((part) => [...part]));
const ascii = (text: string) => [...new TextEncoder().encode(text)];
const uint32 = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];

test.each(["png", "jpeg", "gif", "webp", "avif"] as const)("a real %s ends at its last byte", async (format) => {
  const image = await createTestImage(format);
  const contentType = `image/${format}`;
  expect(findImageEnd(image, contentType)).toBe(image.length);
  expect(findImageEnd(join(image, ascii("PK trailing")), contentType)).toBe(image.length);
});

test("an SVG ends at its last byte (its reader refuses anything after the root)", () => {
  expect(findImageEnd(new Uint8Array(5), "image/svg+xml")).toBe(5);
});

/** A PNG chunk with its length and checksum. */
const chunk = (type: string, data: number[] = [], checksum?: number) => {
  const body = new Uint8Array([...ascii(type), ...data]);
  return [...uint32(data.length), ...body, ...uint32(checksum ?? crc32(body))];
};
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

test("PNG: chunks up to IEND, each with its checksum", () => {
  const png = join(PNG_SIGNATURE, chunk("IHDR", [0, 0, 0, 1]), chunk("IEND"));
  expect(findImageEnd(png, "image/png")).toBe(png.length);
  expect(findImageEnd(join(PNG_SIGNATURE, chunk("IHDR", [1], 7), chunk("IEND")), "image/png")).toBeUndefined();
  expect(findImageEnd(join(PNG_SIGNATURE, chunk("IHDR", [1])), "image/png")).toBeUndefined();
  expect(
    findImageEnd(join(PNG_SIGNATURE, uint32(100), ascii("IDAT"), [1, 2, 3, 4, 5, 6]), "image/png"),
  ).toBeUndefined();
});

test("JPEG: segments, entropy-coded data with stuffing and restarts, then EOI", () => {
  const jpeg = join(
    [0xff, 0xd8],
    [0xff, 0xff, 0xe0, 0, 4, 1, 2],
    [0xff, 0xda, 0, 2, 1, 0xff, 0x00, 2, 0xff, 0xd0, 3, 0xff, 0x01],
    [0xff, 0xda, 0, 2, 4, 0xff, 0xff, 0xd9],
  );
  expect(findImageEnd(jpeg, "image/jpeg")).toBe(jpeg.length);
  expect(findImageEnd(join([0xff, 0xd8, 0xff, 0xd9], [1, 2]), "image/jpeg")).toBe(4);
  expect(findImageEnd(new Uint8Array([0xff, 0xd8, 0x00]), "image/jpeg")).toBeUndefined();
  expect(findImageEnd(new Uint8Array([0xff, 0xd8, 0xff]), "image/jpeg")).toBeUndefined();
  expect(findImageEnd(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]), "image/jpeg")).toBeUndefined();
  expect(findImageEnd(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1]), "image/jpeg")).toBeUndefined();
  expect(findImageEnd(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 9, 1]), "image/jpeg")).toBeUndefined();
  expect(findImageEnd(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2, 0xff]), "image/jpeg")).toBeUndefined();
});

test("GIF: color tables, extensions and images, then the trailer", () => {
  const screen = [...ascii("GIF89a"), 1, 0, 1, 0, 0x80, 0, 0];
  const gif = join(
    screen,
    [0, 0, 0, 255, 255, 255],
    [0x21, 0xf9, 4, 0, 0, 0, 0, 0],
    [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x80, 1, 2, 3, 4, 5, 6, 2, 2, 0x4c, 1, 0],
    [0x3b],
  );
  expect(findImageEnd(gif, "image/gif")).toBe(gif.length);
  const plain = join([...ascii("GIF87a"), 1, 0, 1, 0, 0, 0, 0], [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0, 0], [0x3b]);
  expect(findImageEnd(plain, "image/gif")).toBe(plain.length);
  expect(findImageEnd(join(screen, [0, 0, 0, 1, 1, 1]), "image/gif")).toBeUndefined();
  expect(findImageEnd(join(screen, [0, 0, 0, 1, 1, 1, 0x99]), "image/gif")).toBeUndefined();
  expect(findImageEnd(join(screen, [0, 0, 0, 1, 1, 1, 0x21, 0xf9, 4, 0]), "image/gif")).toBeUndefined();
  expect(findImageEnd(join(screen, [0, 0, 0, 1, 1, 1, 0x2c, 0, 0]), "image/gif")).toBeUndefined();
  expect(
    findImageEnd(join(screen, [0, 0, 0, 1, 1, 1, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 5]), "image/gif"),
  ).toBeUndefined();
});

test("WebP: the RIFF size says where it ends", () => {
  const webp = join(ascii("RIFF"), [4, 0, 0, 0], ascii("WEBP"));
  expect(findImageEnd(webp, "image/webp")).toBe(12);
  expect(findImageEnd(join(webp, [1, 2]), "image/webp")).toBe(12);
  expect(findImageEnd(join(ascii("RIFF"), [9, 0, 0, 0], ascii("WEBP")), "image/webp")).toBeUndefined();
});

test("AVIF: top-level boxes, 64-bit sizes and a last box to the end; it ends where the boxes stop fitting", () => {
  const ftyp = [...uint32(16), ...ascii("ftypavif"), 0, 0, 0, 0];
  const large = [0, 0, 0, 1, ...ascii("mdat"), 0, 0, 0, 0, 0, 0, 0, 18, 1, 2];
  expect(findImageEnd(join(ftyp, large), "image/avif")).toBe(34);
  expect(findImageEnd(join(ftyp, [0, 0, 0, 0, ...ascii("mdat"), 1, 2, 3]), "image/avif")).toBe(27);
  for (const rest of [
    [0, 0, 0, 4, ...ascii("free")],
    [0, 0, 0, 1, ...ascii("mdat"), 0, 0, 0, 0, 0, 0, 0, 4],
    [0, 0, 0, 1, ...ascii("mdat"), 0, 0],
    [0, 0, 0, 99, ...ascii("mdat")],
    [0, 0, 0],
  ])
    expect(findImageEnd(join(ftyp, rest), "image/avif")).toBe(16);
});

test("nothing for a type it doesn't know", () => {
  expect(findImageEnd(new Uint8Array(3), "text/plain")).toBeUndefined();
});
