import sharp from "sharp";
import { findForeignSignature } from "@sharadox/account-web-library/foreign-signature";
import { findImageEnd } from "@sharadox/account-web-library/image-end";
import { sniffImageType } from "@sharadox/account-web-library/image-type";
import { checkSvg } from "@sharadox/account-web-library/svg-check";
import type { UploadCheck, UploadCheckOptions } from "@sharadox/account-web-library/upload-check/type";

/** The largest upload accepted by default: 5 MiB. */
export const UPLOAD_MAXIMUM_BYTES = 5 * 1024 * 1024;

/** The widest and highest image accepted by default, in pixels. */
export const UPLOAD_MAXIMUM_SIDE = 4096;

/** The most pixels decoded by default, every frame of an animation together: four full-size frames. */
export const UPLOAD_MAXIMUM_PIXELS = 4 * UPLOAD_MAXIMUM_SIDE * UPLOAD_MAXIMUM_SIDE;

/** The file name extensions of each type. */
const EXTENSIONS: Record<string, string[]> = {
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg", "jfif"],
  "image/gif": ["gif"],
  "image/webp": ["webp"],
  "image/avif": ["avif"],
  "image/svg+xml": ["svg"],
};

const refuse = (reason: Extract<UploadCheck, { accepted: false }>["reason"]): UploadCheck => ({
  accepted: false,
  reason,
});

/** Whether an SVG is UTF-8 text that `checkSvg` calls safe. */
function safeSvg(bytes: Uint8Array): boolean {
  try {
    return checkSvg(new TextDecoder("utf-8", { fatal: true }).decode(bytes)).safe;
  } catch {
    return false;
  }
}

/**
 * The security checks every upload passes before it is stored, exactly as it came (never re-encoded), whatever the
 * browser checked. In order: some bytes, under the byte limit; a PNG, JPEG, GIF, WebP, AVIF or SVG by its real bytes;
 * the same type as declared, and a file name ending in one of its type's extensions; for SVG, nothing that could run
 * or load anything (`checkSvg`); no polyglot (another format's signature inside, such as a zip, PDF or web page, or
 * anything after the image's own end); then the image is decoded whole (every frame) by the decoder Next.js uses
 * (sharp), which proves it is valid and gives its size, within the width, height and pixel limits.
 *
 * @example
 * const check = await checkUpload(bytes, { declaredType: file.type, fileName: file.name });
 * if (!check.accepted) return refuse(check.reason);
 */
export async function checkUpload(
  bytes: Uint8Array,
  {
    declaredType,
    fileName,
    maximumBytes = UPLOAD_MAXIMUM_BYTES,
    maximumWidth = UPLOAD_MAXIMUM_SIDE,
    maximumHeight = UPLOAD_MAXIMUM_SIDE,
    maximumPixels = UPLOAD_MAXIMUM_PIXELS,
  }: UploadCheckOptions,
): Promise<UploadCheck> {
  if (bytes.length === 0) return refuse("empty");
  if (bytes.length > maximumBytes) return refuse("size");
  const type = sniffImageType(bytes);
  if (!type) return refuse("type");
  if (declaredType.split(";")[0]!.trim().toLowerCase() !== type.contentType) return refuse("mismatch");
  if (fileName !== undefined) {
    const dot = fileName.lastIndexOf(".");
    if (dot < 0 || !EXTENSIONS[type.contentType]!.includes(fileName.slice(dot + 1).toLowerCase()))
      return refuse("extension");
  }
  if (type.contentType === "image/svg+xml" && !safeSvg(bytes)) return refuse("unsafe");
  if (findForeignSignature(bytes)) return refuse("polyglot");
  const end = findImageEnd(bytes, type.contentType);
  if (end === undefined) return refuse("corrupt");
  if (end < bytes.length) return refuse("polyglot");
  try {
    const image = sharp(bytes, { failOn: "error", limitInputPixels: maximumPixels, animated: true });
    const { width, height, pageHeight = height } = await image.metadata();
    if (width > maximumWidth || pageHeight > maximumHeight) return refuse("dimensions");
    await image.stats();
    return { accepted: true, ...type, width, height: pageHeight };
  } catch (error) {
    return refuse(/pixel limit/i.test(String(error)) ? "dimensions" : "corrupt");
  }
}
