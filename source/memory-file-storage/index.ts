import type { FileStorage, StoredObject } from "@sharadox/account-web-library/file-storage/type";

/**
 * File storage in memory, for tests and local runs: `objects` shows what is stored.
 *
 * @example
 * const storage = createMemoryFileStorage();
 * await storage.put("luis-pires-decor/development/account/avatar/0193….png", bytes, "image/png");
 */
export function createMemoryFileStorage(): FileStorage & { objects: Map<string, StoredObject> } {
  const objects = new Map<string, StoredObject>();
  return {
    objects,
    put: async (key, bytes, contentType) => void objects.set(key, { bytes, contentType }),
    get: async (key) => objects.get(key),
    remove: async (key) => void objects.delete(key),
  };
}
