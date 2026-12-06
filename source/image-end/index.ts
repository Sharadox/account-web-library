import { crc32 } from "node:zlib";

const uint32 = (bytes: Uint8Array, at: number) =>
  ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;
const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

/** PNG: chunks (length, type, data, checksum) from after the signature, up to and including IEND. */
function pngEnd(bytes: Uint8Array): number | undefined {
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = uint32(bytes, at);
    const end = at + 12 + length;
    if (end > bytes.length) return undefined;
    if (crc32(bytes.subarray(at + 4, end - 4)) !== uint32(bytes, end - 4)) return undefined;
    const type = ascii(bytes, at + 4, at + 8);
    at = end;
    if (type === "IEND") return at;
  }
  return undefined;
}

const isRestart = (marker: number) => marker >= 0xd0 && marker <= 0xd7;

/** JPEG: segments from after SOI, skipping each scan's entropy-coded data, up to and including EOI. */
function jpegEnd(bytes: Uint8Array): number | undefined {
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) return undefined;
    while (bytes[at] === 0xff) at += 1;
    if (at >= bytes.length) return undefined;
    const marker = bytes[at]!;
    at += 1;
    if (marker === 0xd9) return at;
    if (marker === 0x01 || isRestart(marker)) continue;
    if (at + 2 > bytes.length) return undefined;
    const length = (bytes[at]! << 8) | bytes[at + 1]!;
    if (length < 2) return undefined;
    at += length;
    if (marker === 0xda)
      while (at < bytes.length) {
        const next = bytes[at + 1];
        if (bytes[at] === 0xff && next !== undefined && next !== 0 && !isRestart(next)) break;
        at += 1;
      }
  }
  return undefined;
}

/** GIF: the screen and its colors, then extensions and images (each data a chain of sub-blocks), up to the trailer. */
function gifEnd(bytes: Uint8Array): number | undefined {
  const colorTable = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let at = 13 + colorTable(bytes[10]!);
  const subBlocks = () => {
    while (at < bytes.length) {
      const size = bytes[at]!;
      at += 1 + size;
      if (size === 0) return true;
    }
    return false;
  };
  while (at < bytes.length) {
    const block = bytes[at]!;
    at += 1;
    if (block === 0x3b) return at;
    if (block === 0x21) {
      at += 1;
      if (!subBlocks()) return undefined;
    } else if (block === 0x2c) {
      if (at + 9 > bytes.length) return undefined;
      at += 9 + colorTable(bytes[at + 8]!) + 1;
      if (!subBlocks()) return undefined;
    } else return undefined;
  }
  return undefined;
}

/** WebP: the RIFF header's size, which counts everything after its first 8 bytes. */
function webpEnd(bytes: Uint8Array): number | undefined {
  const end = (8 + (bytes[4]! | (bytes[5]! << 8) | (bytes[6]! << 16) | (bytes[7]! << 24))) >>> 0;
  return end > bytes.length ? undefined : end;
}

/** AVIF (ISO base media): top-level boxes one after another, up to the last one that fits whole. */
function avifEnd(bytes: Uint8Array): number {
  let at = 0;
  while (at + 8 <= bytes.length) {
    let size = uint32(bytes, at);
    if (size === 1) {
      if (at + 16 > bytes.length) break;
      size = uint32(bytes, at + 8) * 2 ** 32 + uint32(bytes, at + 12);
      if (size < 16) break;
    } else if (size === 0) size = bytes.length - at;
    else if (size < 8) break;
    if (at + size > bytes.length) break;
    at += size;
  }
  return at;
}

/**
 * Where an image's own data ends, by its format's structure (PNG after IEND, JPEG after EOI, GIF after its trailer,
 * WebP and AVIF by their sizes); undefined when the structure is broken. Anything after the end was added to the
 * image (a polyglot hides another file there). An SVG's reader already refuses anything after its root, so it ends
 * at its last byte.
 *
 * @example
 * findImageEnd(bytes, "image/png") === bytes.length; // nothing after IEND
 */
export function findImageEnd(bytes: Uint8Array, contentType: string): number | undefined {
  switch (contentType) {
    case "image/png":
      return pngEnd(bytes);
    case "image/jpeg":
      return jpegEnd(bytes);
    case "image/gif":
      return gifEnd(bytes);
    case "image/webp":
      return webpEnd(bytes);
    case "image/avif":
      return avifEnd(bytes);
    case "image/svg+xml":
      return bytes.length;
    default:
      return undefined;
  }
}
