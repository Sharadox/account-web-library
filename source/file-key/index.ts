import type { FileKeyParts } from "@sharadox/account-web-library/file-key/type";

/**
 * The key of a file's object in the Application's bucket (named after the Application), derived from its row:
 * `<index|development>/<area>/<file id>.<extension>`.
 *
 * @example
 * fileKey({ environment: "index", area: "account/avatar", fileId, extension: "png" });
 * // "index/account/avatar/0193….png"
 */
export function fileKey({ environment, area, fileId, extension }: FileKeyParts): string {
  return `${environment}/${area}/${fileId}.${extension}`;
}
