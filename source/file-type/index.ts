import type { FileType, FileUse } from "@sharadox/account-web-library/file-type/type";

/**
 * The area of the account system's objects (`<branch>/account/…`): its listings and deletions stay inside it, so
 * another application's objects in the same bucket are never touched.
 *
 * @example
 * fileAreaPrefix(server.application.branch, ACCOUNT_FILE_AREA); // "development/account/"
 */
export const ACCOUNT_FILE_AREA = "account";

/** The types of files stored, each a table of its own: every file has exactly one row in them. */
export const FILE_TYPES: readonly FileType[] = [
  { identifier: "png", contentType: "image/png", extension: "png", table: "file_png" },
  { identifier: "jpeg", contentType: "image/jpeg", extension: "jpg", table: "file_jpeg" },
  { identifier: "gif", contentType: "image/gif", extension: "gif", table: "file_gif" },
  { identifier: "webp", contentType: "image/webp", extension: "webp", table: "file_webp" },
  { identifier: "avif", contentType: "image/avif", extension: "avif", table: "file_avif" },
  { identifier: "svg", contentType: "image/svg+xml", extension: "svg", table: "file_svg" },
];

/** The uses of files stored (Avatars), each a table of its own: every file has exactly one row in them. */
export const FILE_USES: readonly FileUse[] = [
  { area: ACCOUNT_FILE_AREA, thing: "avatar", table: "file_account_avatar" },
];
