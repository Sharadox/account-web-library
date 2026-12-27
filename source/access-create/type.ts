import type { AccessType } from "@sharadox/account-web-library/access-type/type";
import type { Way } from "@sharadox/account-web-library/way/type";

/** A specific Authorization of an Access: one way of one of its Application's Actions. */
export interface AccessAuthorization {
  actionId: string;
  way: Way;
}

/** What a new Access is given. */
export interface AccessCreate {
  /** What it is: `human` (signing in makes these), `artificial-intelligence` or `application` (any of the three by Create Access). */
  type: AccessType;
  accountId: string;
  /** Null (by default): it never expires. */
  expiresAt?: Date | null;
  /** Its specific Authorizations: with any, it may do only these ways of Actions; without, whatever the account may. */
  authorizations?: AccessAuthorization[];
  /** The one Application it works for (the site's own for a Sign In there; another for Sign In with…). */
  applicationId: string;
  /** When an Authentication completed for it (signing in). */
  authenticatedAt?: Date | null;
  /** It may do no Action at all, whatever its account's Roles (an Application's own, from `client_credentials`). */
  noAction?: boolean;
  now?: number;
}

/** A new Access: its id and the token to hand over once (only its hash is stored). */
export interface CreatedAccess {
  accessId: string;
  token: string;
}
