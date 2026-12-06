import type { MemoryFileStorage } from "@sharadox/account-web-library/memory-file-storage/type";

/**
 * File storage in memory, for tests and local runs: `objects` shows what is stored and `modified` when; `now` is the
 * clock that stamps them (the real one by default).
 *
 * @example
 * const storage = createMemoryFileStorage();
 * await storage.put("development/account/avatar/0193….png", bytes, "image/png");
 */
export function createMemoryFileStorage({ now = Date.now }: { now?: () => number } = {}): MemoryFileStorage {
  const objects: MemoryFileStorage["objects"] = new Map();
  const modified: MemoryFileStorage["modified"] = new Map();
  return {
    objects,
    modified,
    put: async (key, bytes, contentType) => {
      objects.set(key, { bytes, contentType });
      modified.set(key, new Date(now()));
    },
    get: async (key) => objects.get(key),
    remove: async (key) => {
      objects.delete(key);
      modified.delete(key);
    },
    list: async (prefix) =>
      [...objects.keys()]
        .filter((key) => key.startsWith(prefix))
        .sort()
        .map((key) => ({ key, lastModified: modified.get(key)! })),
  };
}
