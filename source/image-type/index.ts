import type { ImageType } from "@sharadox/account-web-library/image-type/type";

const startsWith = (bytes: Uint8Array, prefix: number[], offset = 0) =>
  prefix.every((value, index) => bytes[offset + index] === value);
const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

/** Whether an ISO base media file's `ftyp` box names an AVIF brand, as its major brand or a compatible one. */
function isAvif(bytes: Uint8Array): boolean {
  if (ascii(bytes, 4, 8) !== "ftyp") return false;
  const size = Math.min(((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0, bytes.length);
  const brands = [ascii(bytes, 8, 12)];
  for (let offset = 16; offset + 4 <= size; offset += 4) brands.push(ascii(bytes, offset, offset + 4));
  return brands.some((brand) => brand === "avif" || brand === "avis");
}

/** Whether text is an SVG document: after a byte order mark, an XML declaration, comments and spaces, an `<svg` root. */
function isSvg(bytes: Uint8Array): boolean {
  let rest = new TextDecoder()
    .decode(bytes)
    .replace(/^\uFEFF/, "")
    .trimStart();
  if (rest.startsWith("<?xml")) {
    const end = rest.indexOf("?>");
    if (end < 0) return false;
    rest = rest.slice(end + 2).trimStart();
  }
  while (rest.startsWith("<!--")) {
    const end = rest.indexOf("-->");
    if (end < 0) return false;
    rest = rest.slice(end + 3).trimStart();
  }
  return /^<svg[\s/>]/.test(rest);
}

/**
 * The real type of an image, from its bytes (never from its name or what the browser declared): PNG, JPEG, GIF,
 * WebP, AVIF or SVG; undefined for anything else.
 *
 * @example
 * sniffImageType(bytes); // { contentType: "image/png", extension: "png" }
 */
export function sniffImageType(bytes: Uint8Array): ImageType | undefined {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return { contentType: "image/png", extension: "png" };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { contentType: "image/jpeg", extension: "jpg" };
  if (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a")
    return { contentType: "image/gif", extension: "gif" };
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP")
    return { contentType: "image/webp", extension: "webp" };
  if (isAvif(bytes)) return { contentType: "image/avif", extension: "avif" };
  if (isSvg(bytes)) return { contentType: "image/svg+xml", extension: "svg" };
  return undefined;
}
