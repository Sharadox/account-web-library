/** What an object's key is made of (the bucket is the Application's, named after it). */
export interface FileKeyParts {
  environment: "index" | "development";
  /** Where in the application (`account/avatar`). */
  area: string;
  fileId: string;
  extension: string;
}
