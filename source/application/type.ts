/** What creating an Application came to. */
export type ApplicationCreation =
  { created: true; applicationId: string } | { created: false; reason: "key-invalid" | "key-taken" };

/** What deleting an Application came to (`owner`: the account doesn't own it, or it doesn't exist). */
export type ApplicationDeletion = { deleted: true } | { deleted: false; reason: "owner" };

/** An Application an account owns. */
export interface OwnedApplication {
  id: string;
  key: string;
  createdAt: Date;
}
