/** An Access in force. */
export interface Access {
  id: string;
  accountId: string;
  createdAt: Date;
  /** Null: never expires. */
  expiresAt: Date | null;
  /** When an Authentication last completed on it. */
  authenticatedAt: Date | null;
  /** Its specific Authorizations (empty: whatever the account may). */
  actionIds: string[];
  /** The Application it was given to (Sign In with…), or null. */
  applicationId: string | null;
}
