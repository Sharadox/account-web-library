/** What resetting the account system came to. */
export type AccountSystemReset =
  /** Every row but the migrations' defaults is gone: `files` with their objects, and `objects` left without a row. */
  | { reset: true; files: number; objects: number }
  | {
      reset: false;
      /**
       * `branch-protected`: the server runs on `index` (production: never); `file-storage`: an object was still there
       * after deleting it (nothing else was deleted, to try again).
       */
      reason: "branch-protected" | "file-storage";
    };
