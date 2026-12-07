import { sql, type Expression, type SelectQueryBuilder, type SqlBool } from "kysely";
import type { Page, PageInput, PageKey } from "@sharadox/account-web-library/page/type";

/** The most items a page holds, and how many it holds unless asked for fewer. */
export const PAGE_SIZE = 100;

/** The longest cursor accepted. */
const CURSOR_LENGTH = 2_000;

/** A page asked for wrongly: a `limit` outside 1–100 (`limit`), or a cursor not made by this list (`cursor`). */
export class PageInputError extends Error {
  readonly reason: "limit" | "cursor";
  constructor(reason: "limit" | "cursor") {
    super(reason);
    this.name = "PageInputError";
    this.reason = reason;
  }
}

/**
 * How many items a page holds: `limit` (a whole number from 1 to 100), 100 when left out; throws `PageInputError`
 * otherwise.
 *
 * @example
 * pageLimit(); // 100
 */
export function pageLimit(limit: number = PAGE_SIZE): number {
  if (!Number.isInteger(limit) || limit < 1 || limit > PAGE_SIZE) throw new PageInputError("limit");
  return limit;
}

/**
 * The cursor after an item: its keys' values as text, in an opaque URL-safe string.
 *
 * @example
 * encodeCursor(["shop", "0190…"]); // "WyJzaG9wIiwiMDE5MOKApiJd"
 */
export function encodeCursor(values: string[]): string {
  return Buffer.from(JSON.stringify(values)).toString("base64url");
}

/** A cursor's values, or undefined when it isn't a cursor (a non-empty list of texts, at most 2,000 characters). */
function cursorValues(cursor: string): string[] | undefined {
  if (cursor.length === 0 || cursor.length > CURSOR_LENGTH || !/^[A-Za-z0-9_-]+$/.test(cursor)) return undefined;
  try {
    const values: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString());
    return Array.isArray(values) && values.length > 0 && values.every((value) => typeof value === "string")
      ? values
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether a text is shaped like a cursor (for checking a caller's input before anything runs).
 *
 * @example
 * z.string().refine(isCursor);
 */
export function isCursor(cursor: string): boolean {
  return cursorValues(cursor) !== undefined;
}

/**
 * A cursor's values, `length` of them (the list's keys); throws `PageInputError` when it isn't one of that list's.
 *
 * @example
 * decodeCursor(page.nextCursor, 2); // ["shop", "0190…"]
 */
export function decodeCursor(cursor: string, length: number): string[] {
  const values = cursorValues(cursor);
  if (!values || values.length !== length) throw new PageInputError("cursor");
  return values;
}

/** A cursor's text as the key's type. */
const typed = (value: string, type: PageKey["type"]) =>
  type === "timestamp"
    ? sql`cast(${value} as timestamptz)`
    : type === "uuid"
      ? sql`cast(${value} as uuid)`
      : type === "boolean"
        ? sql`cast(${value} as boolean)`
        : sql`cast(${value} as text)`;

/** The condition that a row comes after the cursor's values in the keys' order. */
function after(keys: PageKey[], values: string[]): Expression<SqlBool> {
  const branches = keys.map((key, index) => {
    const equal = keys
      .slice(0, index)
      .map((earlier, position) => sql`${earlier.expression} = ${typed(values[position]!, earlier.type)}`);
    const value = typed(values[index]!, key.type);
    const beyond = key.direction === "asc" ? sql`${key.expression} > ${value}` : sql`${key.expression} < ${value}`;
    return sql`(${sql.join([...equal, beyond], sql` and `)})`;
  });
  return sql<SqlBool>`(${sql.join(branches, sql` or `)})`;
}

/**
 * Reads one page of a query (keyset paging): the rows after the cursor in the order of `keys` (the last one unique,
 * the id), at most `limit` (100 unless fewer is asked), and the cursor of the next page (null after the last).
 * Throws `PageInputError` for a wrong limit or cursor. Times go into the cursor as Postgres prints them, so rows
 * made in the same millisecond keep their order.
 *
 * @example
 * const page = await readPage(database.selectFrom("rule").select(["id", "identifier"]), keys, { cursor });
 */
export async function readPage<Row>(
  // Any table's query: only selecting, filtering and ordering by its keys are added.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: SelectQueryBuilder<any, any, Row>,
  keys: PageKey[],
  { cursor, limit }: PageInput,
): Promise<Page<Row>> {
  const size = pageLimit(limit);
  const values = cursor ? decodeCursor(cursor, keys.length) : undefined;
  let paged = query.select(keys.map((key, index) => sql<string>`(${key.expression})::text`.as(`page_key_${index}`)));
  if (values) paged = paged.where(after(keys, values));
  for (const key of keys) paged = paged.orderBy(key.expression, key.direction);
  const rows = (await paged.limit(size + 1).execute()) as Record<string, unknown>[];
  const kept = rows.slice(0, size);
  const last = kept.at(-1);
  return {
    items: kept.map((row) => {
      const item = { ...row };
      keys.forEach((_, index) => delete item[`page_key_${index}`]);
      return item as Row;
    }),
    nextCursor: rows.length > size ? encodeCursor(keys.map((_, index) => last![`page_key_${index}`] as string)) : null,
  };
}

/**
 * Every item of a paged list, reading its pages one after another: for what needs the whole list (an export, a
 * check), never for a screen or an answer to a caller.
 *
 * @example
 * const rules = await readEveryPage((page) => listRules(database, { applicationId, ...page }));
 */
export async function readEveryPage<Item>(read: (input: PageInput) => Promise<Page<Item>>): Promise<Item[]> {
  const every: Item[] = [];
  let cursor: string | null = null;
  do {
    const page: Page<Item> = await read({ cursor });
    every.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return every;
}
