import { expect, test } from "vitest";
import { createMemoryFileStorage } from "@sharadox/account-web-library/memory-file-storage";

test("keeps objects in memory: put, get, remove (a missing object is no error)", async () => {
  const storage = createMemoryFileStorage();
  await storage.put("a/b.png", new Uint8Array([1]), "image/png");
  expect(storage.objects.get("a/b.png")).toEqual({ bytes: new Uint8Array([1]), contentType: "image/png" });
  expect(await storage.get("a/b.png")).toEqual({ bytes: new Uint8Array([1]), contentType: "image/png" });
  await storage.remove("a/b.png");
  await storage.remove("a/b.png");
  expect(await storage.get("a/b.png")).toBeUndefined();
});
