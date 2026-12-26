/**
 * What removing files came to: how many were removed, or `file-storage`: an object was still there after deleting it
 * (nothing more was deleted, and every row stays, to try again).
 */
export type FileDelete = { removed: true; count: number } | { removed: false; reason: "file-storage" };
