import type { ImageCheck, ImageCheckOptions } from "@sharadox/account-web-library/image-check/type";
import { sniffImageType } from "@sharadox/account-web-library/image-type";
import { checkSvg } from "@sharadox/account-web-library/svg-check";

/** The largest image accepted by default: 5 MiB. */
export const IMAGE_MAXIMUM_BYTES = 5 * 1024 * 1024;

/**
 * Checks an uploaded image before it is stored exactly as it came (never re-encoded): some bytes, under the size
 * limit, a PNG, JPEG, GIF, WebP, AVIF or SVG by its real bytes, the same type as declared, and, for SVG, nothing that
 * could run or load anything (see `checkSvg`).
 *
 * @example
 * const check = checkImage(bytes, file.type);
 * if (!check.accepted) return refuse(check.reason);
 */
export function checkImage(
  bytes: Uint8Array,
  declaredType: string,
  { maximumBytes = IMAGE_MAXIMUM_BYTES }: ImageCheckOptions = {},
): ImageCheck {
  if (bytes.length === 0) return { accepted: false, reason: "empty" };
  if (bytes.length > maximumBytes) return { accepted: false, reason: "size" };
  const type = sniffImageType(bytes);
  if (!type) return { accepted: false, reason: "type" };
  if (declaredType.split(";")[0]!.trim().toLowerCase() !== type.contentType)
    return { accepted: false, reason: "mismatch" };
  if (type.contentType === "image/svg+xml") {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return { accepted: false, reason: "unsafe" };
    }
    if (!checkSvg(text).safe) return { accepted: false, reason: "unsafe" };
  }
  return { accepted: true, ...type };
}
