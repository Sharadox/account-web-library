/** What deleting a branch's files came to. */
export type BranchFileDeletion =
  /** How many files (with their rows) and how many objects without a row were deleted. */
  | { deleted: true; files: number; objects: number }
  | {
      deleted: false;
      /**
       * `branch-invalid`: not a branch name; `branch-protected`: `index`, `development` or the server's own branch;
       * `file-storage`: an object was still there after deleting it (what is left stays, to try again).
       */
      reason: "branch-invalid" | "branch-protected" | "file-storage";
    };
