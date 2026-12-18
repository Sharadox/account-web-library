"use client";
import { useRef, useState } from "react";
import { PageSentinel } from "@sharadox/account-web-library/page-sentinel";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageRead, PagedList } from "@sharadox/account-web-library/paged-list/type";

/**
 * A list a page at a time on screen: the first page (from the server, undefined while on its way), then the next 100
 * as the list's end scrolls near (`readPage` with the last cursor), until the last. While a page is on its way
 * `loading` is true (show a skeleton like the list's items); `sentinel` goes at the list's end. A refreshed first page
 * (after a change) keeps the pages loaded after it, each item once (by `identify`); a page that fails stops the
 * loading. `complete` once every page is there (none left to read).
 *
 * @example
 * const { items, loading, sentinel } = usePagedList(page, readAccessPage, (access) => access.id);
 */
export function usePagedList<Item>(
  page: Page<Item> | undefined,
  readPage: PageRead<Item> | undefined,
  identify: (item: Item) => string,
): PagedList<Item> {
  const [loaded, setLoaded] = useState<{ items: Item[]; cursor: string | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const cursor = loaded ? loaded.cursor : (page?.nextCursor ?? null);

  const load = async () => {
    if (busy.current || !cursor || !readPage) return;
    busy.current = true;
    setLoading(true);
    try {
      const next = await readPage(cursor);
      setLoaded((before) => ({ items: [...(before?.items ?? []), ...next.items], cursor: next.nextCursor }));
    } catch {
      setLoaded((before) => ({ items: before?.items ?? [], cursor: null }));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const seen = new Set<string>();
  const items =
    page &&
    [...page.items, ...(loaded?.items ?? [])].filter((item) => {
      const key = identify(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return {
    items,
    loading,
    complete: page !== undefined && cursor === null,
    sentinel: page && cursor && readPage && !loading ? <PageSentinel onVisible={() => void load()} /> : null,
  };
}
