/** An Access as Account Settings lists it. */
export interface ListedAccess {
  id: string;
  createdAt: Date;
  /** Null: never expires. */
  expiresAt: Date | null;
  /** Whether it is the Access this list was asked with. */
  current: boolean;
  /** The one Application it works for. */
  applicationIdentifier: string;
  /** Its specific Authorizations (empty: whatever the account may). */
  actions: { applicationIdentifier: string; actionIdentifier: string }[];
}
