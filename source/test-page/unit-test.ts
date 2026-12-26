import { expect, test } from "vitest";
import { readPagesOfOne } from "@sharadox/account-web-library/test-page";

test("reads a list one item per page, to its end", async () => {
  const items = ["a", "b", "c"];
  const limits: (number | undefined)[] = [];
  const read = async ({ cursor, limit }: { cursor?: string | null; limit?: number }) => {
    limits.push(limit);
    const start = cursor ? Number(cursor) : 0;
    return { items: items.slice(start, start + 1), nextCursor: start + 1 < items.length ? String(start + 1) : null };
  };
  expect(await readPagesOfOne(read)).toEqual(items);
  expect(limits).toEqual([1, 1, 1]);
});
