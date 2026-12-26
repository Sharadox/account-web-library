import { readEveryPage } from "@sharadox/account-web-library/page";
import type { Page, PageInput } from "@sharadox/account-web-library/page/type";

/**
 * For tests: a paged list read one item per page, following each page's cursor to the end; equal to the whole list
 * when the cursor keeps its order.
 *
 * @example
 * expect(await readPagesOfOne((page) => listRules(database, { applicationId, ...page }))).toEqual(whole);
 */
export function readPagesOfOne<Item>(read: (input: PageInput) => Promise<Page<Item>>): Promise<Item[]> {
  return readEveryPage((page) => read({ ...page, limit: 1 }));
}
