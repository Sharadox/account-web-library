/** An image type known from its bytes: its media type and the extension it is stored with. */
export interface ImageType {
  contentType: "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "image/avif" | "image/svg+xml";
  extension: "png" | "jpg" | "gif" | "webp" | "avif" | "svg";
}
