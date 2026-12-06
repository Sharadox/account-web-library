import type { ImageType } from "@sharadox/account-web-library/image-type/type";

/** Why an upload was refused. */
export type UploadRefusal =
  /** No bytes. */
  | "empty"
  /** Over the byte limit. */
  | "size"
  /** Not a type allowed (PNG, JPEG, GIF, WebP, AVIF, SVG), by its bytes. */
  | "type"
  /** The bytes are another type than the declared one. */
  | "mismatch"
  /** The file name's extension isn't one of its type's. */
  | "extension"
  /** An SVG that could run or load something (or isn't UTF-8). */
  | "unsafe"
  /** Another kind of file is hidden inside it, or something comes after the image's end. */
  | "polyglot"
  /** Its structure is broken, or it doesn't decode. */
  | "corrupt"
  /** Wider, higher or more pixels (all frames together) than allowed. */
  | "dimensions";

/** What checking an upload came to: its real type and size, or why it was refused. */
export type UploadCheck =
  ({ accepted: true; width: number; height: number } & ImageType) | { accepted: false; reason: UploadRefusal };

/** What the upload says about itself, and the limits. */
export interface UploadCheckOptions {
  /** The content type the browser declared (`file.type`). */
  declaredType: string;
  /** The file's name as uploaded (`file.name`), whose extension must be its type's. */
  fileName?: string;
  /** The largest file, in bytes (`UPLOAD_MAXIMUM_BYTES`, 5 MiB, by default). */
  maximumBytes?: number;
  /** The widest image, in pixels (`UPLOAD_MAXIMUM_SIDE`, 4096, by default). */
  maximumWidth?: number;
  /** The highest image (one frame), in pixels (`UPLOAD_MAXIMUM_SIDE`, 4096, by default). */
  maximumHeight?: number;
  /** The most pixels decoded, every frame together (`UPLOAD_MAXIMUM_PIXELS` by default). */
  maximumPixels?: number;
}
