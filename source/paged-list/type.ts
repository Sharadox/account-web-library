import type { ReactNode } from "react";
import type { Page } from "@sharadox/account-web-library/page/type";

/** Reads the page after a cursor (a server action around the list's function). */
export type PageRead<Item> = (cursor: string) => Promise<Page<Item>>;

/** What a list shows at its end while it pages: whether the next page is on its way (show a skeleton like its items), and the mark that asks for it. */
export interface PageMore {
  loading: boolean;
  sentinel: ReactNode;
}

/** A paged list as a screen shows it: every item loaded so far (undefined while the first page is on its way), and its end. */
export interface PagedList<Item> extends PageMore {
  items: Item[] | undefined;
  /** Every page is there: the first came and no other is left to read. */
  complete: boolean;
}
