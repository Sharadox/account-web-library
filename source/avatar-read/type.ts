/** An account's Avatar: its file and where its object is. */
export interface Avatar {
  fileId: string;
  /** The object's key (`fileKey`). */
  key: string;
  contentType: string;
  byteSize: number;
  createdAt: Date;
}
