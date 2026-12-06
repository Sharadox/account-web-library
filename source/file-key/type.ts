/** What an object's key is made of. */
export interface FileKeyParts {
  /** The Application's key, which is also its bucket's name. */
  applicationKey: string;
  environment: "index" | "development";
  /** Where in the application (`account/avatar`). */
  area: string;
  fileId: string;
  extension: string;
}
