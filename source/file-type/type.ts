/** A type of file the account system stores: its media type, its object's extension and the table of its files. */
export interface FileType {
  identifier: "png" | "jpeg" | "gif" | "webp" | "avif" | "svg";
  contentType: string;
  extension: string;
  table: "file_png" | "file_jpeg" | "file_gif" | "file_webp" | "file_avif" | "file_svg";
}

/** A use of files: an area of an application, a thing in it (its objects' keys say both) and the table of its files. */
export interface FileUse {
  area: "account";
  thing: "avatar";
  table: "file_account_avatar";
}
