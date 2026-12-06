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

test("lists the objects under a prefix with when they were stored, by key", async () => {
  let now = 1_000;
  const storage = createMemoryFileStorage({ now: () => now });
  await storage.put("x.development/account/avatar/b.png", new Uint8Array([1]), "image/png");
  now = 2_000;
  await storage.put("x.development/account/avatar/a.png", new Uint8Array([1]), "image/png");
  await storage.put("x.developmentx/a.png", new Uint8Array([1]), "image/png");
  await storage.put("development/a.png", new Uint8Array([1]), "image/png");
  expect(await storage.list("x.development/")).toEqual([
    { key: "x.development/account/avatar/a.png", lastModified: new Date(2_000) },
    { key: "x.development/account/avatar/b.png", lastModified: new Date(1_000) },
  ]);
  storage.modified.set("development/a.png", new Date(5));
  expect(await storage.list("development/")).toEqual([{ key: "development/a.png", lastModified: new Date(5) }]);
  await storage.remove("development/a.png");
  expect(await storage.list("development/")).toEqual([]);
  expect(storage.modified.has("development/a.png")).toBe(false);
});

test("stamps objects with the real time by default", async () => {
  const storage = createMemoryFileStorage();
  const before = Date.now();
  await storage.put("a.png", new Uint8Array([1]), "image/png");
  expect(storage.modified.get("a.png")!.getTime()).toBeGreaterThanOrEqual(before);
});
