import type { FileUse } from "@sharadox/account-web-library/file-type/type";

/** A file to record: where it belongs and what it is. */
export interface FileRecording {
  applicationId: string;
  /** The git branch it is stored under (`index`, `development`, `<feature>.development`). */
  branch: string;
  /** The area of the application (`account`): with `thing`, one of `FILE_USES`. */
  area: FileUse["area"];
  /** The thing in the area (`avatar`). */
  thing: FileUse["thing"];
  /** The media type, from the content (`image/png`): one of `FILE_TYPES`, which gives the object's extension. */
  contentType: string;
  byteSize: number;
  now?: number;
}

/** A stored file's row with its use (area and thing) and type (media type and extension), and the key of its object. */
export interface StoredFile {
  fileId: string;
  applicationId: string;
  branch: string;
  area: string;
  thing: string;
  contentType: string;
  extension: string;
  byteSize: number;
  createdAt: Date;
  /** `<branch>/<area>/<thing>/<file id>.<extension>` (see `fileKey`). */
  key: string;
}

/** Which files to read: by id, by branch, or by Application (one of them). */
export type FileFilter = { fileIds: string[] } | { branch: string } | { applicationId: string };
