"use client";
import { useCallback, useState } from "react";
import type { OptimisticItem } from "@sharadox/account-web-library/optimistic-list/type";

/**
 * A list whose changes show at once: an addition appears with a loader, a removal keeps a loader on its item until it
 * goes; refused (`run` answers false), either is taken back. The page's own list (`base`, refreshed after each
 * change) takes over as it arrives; items are known by `identify` (a key), never by an id the server gives.
 *
 * @example
 * const actions = useOptimisticList(application.actions, (action) => action.key);
 * await actions.add({ key, requiresAuthentication }, () => run(() => defineAction({ … })));
 */
export function useOptimisticList<Item>(base: readonly Item[], identify: (item: Item) => string) {
  const [added, setAdded] = useState<{ item: Item; pending: boolean }[]>([]);
  const [removing, setRemoving] = useState<ReadonlyMap<string, boolean>>(new Map());
  const baseIds = new Set(base.map(identify));
  const all = [
    ...base.map((item) => ({ item, pending: false })),
    ...added.filter(({ item }) => !baseIds.has(identify(item))),
  ];
  const items: OptimisticItem<Item>[] = all
    .filter(({ item }) => removing.get(identify(item)) !== false)
    .map(({ item, pending }) => ({ item, pending: pending || removing.get(identify(item)) === true }));
  const present = new Set(all.map(({ item }) => identify(item)));

  const add = async (item: Item, run: () => Promise<boolean>): Promise<boolean> => {
    const id = identify(item);
    if (present.has(id) && removing.get(id) !== false) return false;
    const others = (list: { item: Item; pending: boolean }[]) => list.filter((entry) => identify(entry.item) !== id);
    setAdded((list) => [...others(list), { item, pending: true }]);
    setRemoving((map) => withOut(map, id));
    const done = await run();
    setAdded((list) => (done ? [...others(list), { item, pending: false }] : others(list)));
    return done;
  };

  const remove = useCallback(async (id: string, run: () => Promise<boolean>): Promise<boolean> => {
    setRemoving((map) => new Map(map).set(id, true));
    const done = await run();
    setRemoving((map) => (done ? new Map(map).set(id, false) : withOut(map, id)));
    return done;
  }, []);

  return { items, add, remove };
}

/** The map without `id`. */
function withOut(map: ReadonlyMap<string, boolean>, id: string): ReadonlyMap<string, boolean> {
  const copy = new Map(map);
  copy.delete(id);
  return copy;
}
