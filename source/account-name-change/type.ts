/** What changing the Name came to. */
export type AccountNameChange = { changed: true; name: string } | { changed: false; reason: "name" };
