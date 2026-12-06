/** What creating an Application came to. */
export type ApplicationCreation =
  | { created: true; applicationId: string }
  | { created: false; reason: "defined-identifier-invalid" | "defined-identifier-taken" };

/**
 * What deleting an Application came to (`owner`: the account doesn't own it, or it doesn't exist; `file-storage`: one
 * of its files' objects couldn't be deleted, so nothing else was).
 */
export type ApplicationDeletion = { deleted: true } | { deleted: false; reason: "owner" | "file-storage" };

/** An Application an account owns. */
export interface OwnedApplication {
  id: string;
  identifier: string;
  createdAt: Date;
}
