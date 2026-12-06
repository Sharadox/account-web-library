import type { FileStorage, StoredObject } from "@sharadox/account-web-library/file-storage/type";

/** File storage in memory, with what it holds in view. */
export interface MemoryFileStorage extends FileStorage {
  /** Every object, by key. */
  objects: Map<string, StoredObject>;
  /** When each object was stored, by key (set one to make it older). */
  modified: Map<string, Date>;
}
