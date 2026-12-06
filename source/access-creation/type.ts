/** What a new Access is given. */
export interface AccessCreation {
  accountId: string;
  /** Null (by default): it never expires. */
  expiresAt?: Date | null;
  /** Its specific Authorizations: with any, it may do only these Actions; without, whatever the account may. */
  actionIds?: string[];
  /** The one Application it works for (the site's own for a Sign In there; another for Sign In with…). */
  applicationId: string;
  /** When an Authentication completed for it (signing in). */
  authenticatedAt?: Date | null;
  now?: number;
}

/** A new Access: its id and the token to hand over once (only its hash is stored). */
export interface CreatedAccess {
  accessId: string;
  token: string;
}
