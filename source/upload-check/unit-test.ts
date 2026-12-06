import { crc32 } from "node:zlib";
import { expect, test } from "vitest";
import { createTestImage } from "@sharadox/account-web-library/test-image";
import { checkUpload, UPLOAD_MAXIMUM_BYTES } from "@sharadox/account-web-library/upload-check";

const join = (...parts: (Uint8Array | number[])[]) => new Uint8Array(parts.flatMap((part) => [...part]));
const ascii = (text: string) => [...new TextEncoder().encode(text)];
const uint32 = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const chunk = (type: string, data: number[] = []) => {
  const body = new Uint8Array([...ascii(type), ...data]);
  return [...uint32(data.length), ...body, ...uint32(crc32(body))];
};
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** A PNG cut before its IEND chunk, so chunks can be added in between. */
const withChunk = (png: Uint8Array, ...chunks: number[][]) =>
  join(png.subarray(0, png.length - 12), ...chunks, chunk("IEND"));

test.each([
  ["png", "image/png", "png", "a.png"],
  ["jpeg", "image/jpeg", "jpg", "photo.JPEG"],
  ["gif", "image/gif", "gif", "moving.gif"],
  ["webp", "image/webp", "webp", "x.webp"],
  ["avif", "image/avif", "avif", "x.avif"],
  ["svg", "image/svg+xml", "svg", "drawing.svg"],
] as const)(
  "accepts a real %s whose type and name agree, with its size",
  async (format, contentType, extension, fileName) => {
    const bytes = await createTestImage(format, { width: 3, height: 2 });
    expect(await checkUpload(bytes, { declaredType: contentType, fileName })).toEqual({
      accepted: true,
      contentType,
      extension,
      width: 3,
      height: 2,
    });
  },
);

test("the declared type in any case and with parameters; the name is optional; a JPEG may end in .jpg or .jfif", async () => {
  const png = await createTestImage("png");
  expect(await checkUpload(png, { declaredType: " Image/PNG; charset=binary" })).toMatchObject({ accepted: true });
  const jpeg = await createTestImage("jpeg");
  expect(await checkUpload(jpeg, { declaredType: "image/jpeg", fileName: "a.b.jpg" })).toMatchObject({
    accepted: true,
  });
  expect(await checkUpload(jpeg, { declaredType: "image/jpeg", fileName: "a.jfif" })).toMatchObject({ accepted: true });
});

test("refuses empty, too large, unknown, mismatched and misnamed files", async () => {
  const png = await createTestImage("png");
  const check = (bytes: Uint8Array, declaredType: string, more = {}) => checkUpload(bytes, { declaredType, ...more });
  expect(await check(new Uint8Array(), "image/png")).toEqual({ accepted: false, reason: "empty" });
  expect(await check(png, "image/png", { maximumBytes: 5 })).toEqual({ accepted: false, reason: "size" });
  expect(await check(new Uint8Array(UPLOAD_MAXIMUM_BYTES + 1), "image/png")).toEqual({
    accepted: false,
    reason: "size",
  });
  expect(await check(new TextEncoder().encode("hello"), "text/plain")).toEqual({ accepted: false, reason: "type" });
  expect(await check(png, "image/jpeg")).toEqual({ accepted: false, reason: "mismatch" });
  expect(await check(png, "image/png", { fileName: "a.jpg" })).toEqual({ accepted: false, reason: "extension" });
  expect(await check(png, "image/png", { fileName: "png" })).toEqual({ accepted: false, reason: "extension" });
  expect(await check(png, "image/png", { fileName: "a.png.html" })).toEqual({ accepted: false, reason: "extension" });
});

test("refuses an SVG that could run or load something, or isn't UTF-8", async () => {
  const encode = (text: string) => new TextEncoder().encode(text);
  expect(
    await checkUpload(encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'), {
      declaredType: "image/svg+xml",
    }),
  ).toEqual({ accepted: false, reason: "unsafe" });
  expect(
    await checkUpload(new Uint8Array([...encode("<svg>"), 0xff, ...encode("</svg>")]), {
      declaredType: "image/svg+xml",
    }),
  ).toEqual({ accepted: false, reason: "unsafe" });
});

test("refuses polyglots: another format's signature inside, or anything after the image's end", async () => {
  const png = await createTestImage("png");
  const zip = [...ascii("PK"), 3, 4, 20, 0, ...ascii("payload")];
  const refused = { accepted: false, reason: "polyglot" };
  expect(await checkUpload(join(png, zip), { declaredType: "image/png" })).toEqual(refused);
  expect(await checkUpload(withChunk(png, chunk("tEXt", ascii("a\0%PDF-1.7"))), { declaredType: "image/png" })).toEqual(
    refused,
  );
  expect(await checkUpload(join(png, ascii("tail")), { declaredType: "image/png" })).toEqual(refused);
  const jpeg = await createTestImage("jpeg");
  expect(await checkUpload(join(jpeg, [1]), { declaredType: "image/jpeg" })).toEqual(refused);
  const gif = await createTestImage("gif");
  expect(await checkUpload(join(gif, [1]), { declaredType: "image/gif" })).toEqual(refused);
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><text>%PDF-1.7</text></svg>');
  expect(await checkUpload(svg, { declaredType: "image/svg+xml" })).toEqual(refused);
});

test("refuses a broken structure, and an image that doesn't decode", async () => {
  const png = await createTestImage("png");
  const broken = png.slice();
  broken[20] = broken[20]! ^ 1;
  expect(await checkUpload(broken, { declaredType: "image/png" })).toEqual({ accepted: false, reason: "corrupt" });
  const header = [0, 0, 0, 2, 0, 0, 0, 2, 8, 2, 0, 0, 0];
  const garbage = join(PNG_SIGNATURE, chunk("IHDR", header), chunk("IDAT", [1, 2, 3, 4]), chunk("IEND"));
  expect(await checkUpload(garbage, { declaredType: "image/png" })).toEqual({ accepted: false, reason: "corrupt" });
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="-5"></svg>');
  expect(await checkUpload(svg, { declaredType: "image/svg+xml" })).toEqual({ accepted: false, reason: "corrupt" });
});

test("refuses images over the size limits", async () => {
  const wide = await createTestImage("png", { width: 4097, height: 1 });
  expect(await checkUpload(wide, { declaredType: "image/png" })).toEqual({ accepted: false, reason: "dimensions" });
  const svg = await createTestImage("svg", { width: 2, height: 9000 });
  expect(await checkUpload(svg, { declaredType: "image/svg+xml" })).toEqual({ accepted: false, reason: "dimensions" });
  const png = await createTestImage("png", { width: 3, height: 3 });
  expect(await checkUpload(png, { declaredType: "image/png", maximumWidth: 2 })).toEqual({
    accepted: false,
    reason: "dimensions",
  });
  expect(await checkUpload(png, { declaredType: "image/png", maximumHeight: 2 })).toEqual({
    accepted: false,
    reason: "dimensions",
  });
  expect(await checkUpload(png, { declaredType: "image/png", maximumPixels: 8 })).toEqual({
    accepted: false,
    reason: "dimensions",
  });
});
