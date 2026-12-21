/**
 * Moved to `@sharadox/file-web-library/upload-check`; this path keeps working for those who import it from here.
 *
 * @example
 * const check = await checkUpload(bytes, { declaredType: file.type, fileName: file.name });
 */
export {
  UPLOAD_MAXIMUM_BYTES,
  UPLOAD_MAXIMUM_SIDE,
  UPLOAD_MAXIMUM_PIXELS,
  checkUpload,
} from "@sharadox/file-web-library/upload-check";
