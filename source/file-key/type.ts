/** What an object's key is made of (the bucket is the Application's, named after it). */
export interface FileKeyParts {
  /** The git branch it was stored under (`index`, `development`, `<feature>.development`). */
  branch: string;
  /** The area of the application (`account`). */
  area: string;
  /** The thing in the area (`avatar`). */
  thing: string;
  fileId: string;
  extension: string;
}
