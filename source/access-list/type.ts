/** An Access as Account Settings lists it. */
export interface ListedAccess {
  id: string;
  createdAt: Date;
  /** Null: never expires. */
  expiresAt: Date | null;
  /** Whether it is the Access this list was asked with. */
  current: boolean;
  /** The Application it was given to (Sign In with…), or null. */
  applicationKey: string | null;
  /** Its specific Authorizations (empty: whatever the account may). */
  actions: { applicationKey: string; actionKey: string }[];
}
