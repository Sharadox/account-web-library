/** An item as shown: with a loader while its addition or removal is on its way. */
export interface OptimisticItem<Item> {
  item: Item;
  pending: boolean;
}
