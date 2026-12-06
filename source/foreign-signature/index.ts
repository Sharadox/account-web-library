import type { ForeignFormat } from "@sharadox/account-web-library/foreign-signature/type";

/** Signatures found by their exact bytes. */
const EXACT: [ForeignFormat, Buffer][] = [
  // A zip's directory end, on disk 0 (what zip readers look for).
  ["zip", Buffer.from([0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0])],
  ["pdf", Buffer.from("%PDF-")],
  ["rar", Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])],
  ["7z", Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])],
];

/** Markup signatures, found in any case. */
const MARKUP: [ForeignFormat, string][] = [
  ["html", "<html"],
  ["html", "<!doctype html"],
  ["html", "<script"],
  ["html", "<iframe"],
  ["html", "<body"],
  ["php", "<?php"],
];

/** A zip entry's header: `PK\x03\x04` and the version needed to extract it (1.0 to 6.3). */
const ZIP_ENTRY = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

function hasZipEntry(buffer: Buffer): boolean {
  for (let at = buffer.indexOf(ZIP_ENTRY); at >= 0; at = buffer.indexOf(ZIP_ENTRY, at + 1)) {
    const version = buffer[at + 4];
    if (version !== undefined && version >= 10 && version <= 63 && buffer[at + 5] === 0) return true;
  }
  return false;
}

/**
 * The format of another kind of file hidden inside some bytes (what makes a polyglot: a file that is also a zip, a
 * PDF, an archive or a web page), or undefined. Zip headers count only with a plausible version, so the random bytes
 * of compressed images almost never match by chance.
 *
 * @example
 * findForeignSignature(pngWithZipInside); // "zip"
 */
export function findForeignSignature(bytes: Uint8Array): ForeignFormat | undefined {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (hasZipEntry(buffer)) return "zip";
  for (const [format, signature] of EXACT) if (buffer.includes(signature)) return format;
  const lower = Buffer.from(bytes.map((byte) => (byte >= 0x41 && byte <= 0x5a ? byte + 0x20 : byte)));
  for (const [format, signature] of MARKUP) if (lower.includes(signature, 0, "latin1")) return format;
  return undefined;
}
