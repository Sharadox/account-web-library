import type { Expression } from "kysely";

/** Which page of a list to read: after `cursor` (the previous page's `nextCursor`; none: the first), `limit` items (1–100, 100 when left out). */
export interface PageInput {
  cursor?: string | null;
  limit?: number;
}

/** One page of a list: its items, and the cursor of the next page (null: this is the last). */
export interface Page<Item> {
  items: Item[];
  nextCursor: string | null;
}

/**
 * One key of a list's order: the expression ordered by, its direction, and its Postgres type (how a cursor's text is
 * read back). The last key must be unique (the row's id), so the order never ties.
 */
export interface PageKey {
  expression: Expression<unknown>;
  direction: "asc" | "desc";
  type: "text" | "timestamp" | "uuid" | "boolean";
}
