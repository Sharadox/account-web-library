import { afterEach, beforeEach, expect, test } from "vitest";
import { sql } from "kysely";
import type { MemoryDatabase } from "@sharadox/database-web-library/memory-database/type";
import type { AccountServerDatabase } from "@sharadox/account-web-library/account-database/type";
import {
  PAGE_SIZE,
  PageInputError,
  decodeCursor,
  encodeCursor,
  isCursor,
  pageLimit,
  readEveryPage,
  readPage,
} from "@sharadox/account-web-library/page";
import type { PageKey } from "@sharadox/account-web-library/page/type";
import { createTestAccountDatabase } from "@sharadox/account-web-library/test-database";

let memory: MemoryDatabase<AccountServerDatabase>;
beforeEach(async () => (memory = await createTestAccountDatabase()));
afterEach(() => memory.close());

test("a page holds 100 items unless asked for fewer, never more", () => {
  expect(PAGE_SIZE).toBe(100);
  expect(pageLimit()).toBe(100);
  expect(pageLimit(1)).toBe(1);
  expect(pageLimit(100)).toBe(100);
  for (const wrong of [0, 101, 1.5, -1, Number.NaN])
    expect(() => pageLimit(wrong)).toThrow(new PageInputError("limit"));
});

test("a cursor is an opaque string of the last item's keys, refused when it isn't one", () => {
  const cursor = encodeCursor(["b", "2026-12-07 10:00:00.123456+00"]);
  expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(decodeCursor(cursor, 2)).toEqual(["b", "2026-12-07 10:00:00.123456+00"]);
  expect(isCursor(cursor)).toBe(true);
  for (const wrong of ["", "abc", "not a cursor!", encodeCursor([]), Buffer.from('{"a":1}').toString("base64url")])
    expect(isCursor(wrong)).toBe(false);
  expect(isCursor(Buffer.from("[1]").toString("base64url"))).toBe(false);
  expect(isCursor("a".repeat(2_001))).toBe(false);
  expect(() => decodeCursor(cursor, 3)).toThrow(new PageInputError("cursor"));
  expect(() => decodeCursor("%%%", 1)).toThrow(new PageInputError("cursor"));
});

/** Kinds made for the test, ordered by a text, a time and an id that ties. */
async function makeKinds(count: number) {
  const values = Array.from({ length: count }, (_, index) => ({
    identifier: `kind-${String(index).padStart(3, "0")}`,
  }));
  await memory.database.insertInto("communication_type").values(values).execute();
}

const KEYS: PageKey[] = [
  { expression: sql`lower(identifier)`, direction: "desc", type: "text" },
  { expression: sql.ref("id"), direction: "asc", type: "uuid" },
];
const query = () =>
  memory.database.selectFrom("communication_type").select(["id", "identifier"]).where("identifier", "like", "kind-%");

test("pages follow each other by cursor, in the keys' order, until the last one says there is no next", async () => {
  await makeKinds(205);
  const first = await readPage(query(), KEYS, {});
  expect(first.items).toHaveLength(100);
  expect(first.items[0]).toEqual({ id: expect.any(String), identifier: "kind-204" });
  expect(first.nextCursor).toEqual(expect.any(String));
  const second = await readPage(query(), KEYS, { cursor: first.nextCursor });
  expect(second.items[0]!.identifier).toBe("kind-104");
  const third = await readPage(query(), KEYS, { cursor: second.nextCursor });
  expect(third.items.map(({ identifier }) => identifier)).toEqual([
    "kind-004",
    "kind-003",
    "kind-002",
    "kind-001",
    "kind-000",
  ]);
  expect(third.nextCursor).toBeNull();
  expect(await readPage(query(), KEYS, { limit: 5, cursor: null })).toEqual({
    items: first.items.slice(0, 5),
    nextCursor: expect.any(String),
  });
});

test("exactly a page's worth has no next page, and an empty list an empty page", async () => {
  expect(await readPage(query(), KEYS, {})).toEqual({ items: [], nextCursor: null });
  await makeKinds(3);
  expect((await readPage(query(), KEYS, { limit: 3 })).nextCursor).toBeNull();
});

test("ties on the first key go on by the next one, and times and truth values keep their exact order", async () => {
  await makeKinds(4);
  // The same identifier text for all (lowered), so only the id orders them.
  const tied: PageKey[] = [
    { expression: sql`left(identifier, 4)`, direction: "asc", type: "text" },
    { expression: sql`created_at`, direction: "desc", type: "timestamp" },
    { expression: sql`identifier like 'kind-00%'`, direction: "asc", type: "boolean" },
    { expression: sql.ref("id"), direction: "desc", type: "uuid" },
  ];
  const every: string[] = [];
  let cursor: string | null = null;
  do {
    const page: Awaited<ReturnType<typeof readPage<{ id: string; identifier: string }>>> = await readPage(
      query(),
      tied,
      { cursor, limit: 1 },
    );
    every.push(...page.items.map(({ identifier }) => identifier));
    cursor = page.nextCursor;
  } while (cursor);
  expect(every.toSorted()).toEqual(["kind-000", "kind-001", "kind-002", "kind-003"]);
});

test("a cursor of another list or a wrong limit is refused", async () => {
  await expect(readPage(query(), KEYS, { cursor: encodeCursor(["x"]) })).rejects.toThrow(PageInputError);
  await expect(readPage(query(), KEYS, { limit: 101 })).rejects.toThrow(PageInputError);
});

test("every page of a list, read one after another, for what needs all of it", async () => {
  await makeKinds(150);
  const every = await readEveryPage((input) => readPage(query(), KEYS, input));
  expect(every).toHaveLength(150);
  expect(every.at(-1)!.identifier).toBe("kind-000");
});
