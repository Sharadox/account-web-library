/** What changing the Name came to. */
export type AccountNameSet = { changed: true; name: string } | { changed: false; reason: "name" };
