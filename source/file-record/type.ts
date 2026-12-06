/** A file to record: where it belongs and what it is. */
export interface FileRecording {
  applicationId: string;
  /** The git branch it is stored under (`index`, `development`, `<feature>.development`). */
  branch: string;
  /** The area of the application (`account`). */
  area: string;
  /** The thing in the area (`avatar`). */
  thing: string;
  /** The media type, from the content (`image/png`). */
  contentType: string;
  extension: string;
  byteSize: number;
  now?: number;
}

/** A stored file's row with its kinds, and the key of its object. */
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
