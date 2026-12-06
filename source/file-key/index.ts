import type { FileKeyParts } from "@sharadox/account-web-library/file-key/type";

/**
 * The key of a file's object, derived from its row: `<application>/<index|development>/<area>/<file id>.<extension>`
 * (the bucket is named after the application too).
 *
 * @example
 * fileKey({ applicationKey: "luis-pires-decor", environment: "index", area: "account/avatar", fileId, extension: "png" });
 * // "luis-pires-decor/index/account/avatar/0193….png"
 */
export function fileKey({ applicationKey, environment, area, fileId, extension }: FileKeyParts): string {
  return `${applicationKey}/${environment}/${area}/${fileId}.${extension}`;
}
