/** What deleting an account came to. */
export type AccountDeletion =
  | { deleted: true }
  /** `application-owner`: it owns an Application (delete those first); `account`: no such account. */
  | { deleted: false; reason: "application-owner" | "account" };
