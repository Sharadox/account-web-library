import type { ImageType } from "@sharadox/account-web-library/image-type/type";

/** What checking an uploaded image came to. */
export type ImageCheck =
  | ({ accepted: true } & ImageType)
  /**
   * `empty`: no bytes; `size`: over the limit; `type`: not an image type allowed; `mismatch`: the bytes are another
   * type than declared; `unsafe`: an SVG that could run or load something (or isn't UTF-8).
   */
  | { accepted: false; reason: "empty" | "size" | "type" | "mismatch" | "unsafe" };

export interface ImageCheckOptions {
  /** The largest file, in bytes (5 MiB by default). */
  maximumBytes?: number;
}
