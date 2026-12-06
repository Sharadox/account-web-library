/** What deleting an account came to. */
export type AccountDeletion =
  | { deleted: true }
  /**
   * `account`: no such account; `file-storage`: an object (of an Application it owns, or its Avatar) couldn't be
   * deleted, so the account stays, to try again.
   */
  | { deleted: false; reason: "account" | "file-storage" };
