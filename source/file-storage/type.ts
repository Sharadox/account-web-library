/** A stored object's bytes and type. */
export interface StoredObject {
  bytes: Uint8Array;
  contentType: string;
}

/** An object found by listing: its key and when it was stored. */
export interface ListedObject {
  key: string;
  lastModified: Date;
}

/**
 * Where files live (object storage such as S3): every object has a `file` row, and the row is deleted only after
 * its object. `createAmazonS3FileStorage` for deployments, `createMemoryFileStorage` for tests.
 */
export interface FileStorage {
  /** Stores bytes under `key` (objects are immutable: a new file gets a new key). */
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** The object under `key`, or undefined. */
  get(key: string): Promise<StoredObject | undefined>;
  /** Deletes the object under `key`; a missing object is not an error. */
  remove(key: string): Promise<void>;
  /** Every object whose key starts with `prefix` (all pages), by key. */
  list(prefix: string): Promise<ListedObject[]>;
}
