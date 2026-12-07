import type { AccessKind } from "@sharadox/account-web-library/access-kind/type";
import type { AccessAuthorization } from "@sharadox/account-web-library/access-create/type";

/** An Access in force. */
export interface Access {
  id: string;
  accountId: string;
  createdAt: Date;
  /** Null: never expires. */
  expiresAt: Date | null;
  /** When an Authentication last completed on it (null: none yet). */
  authenticatedAt: Date | null;
  /** Its specific Authorizations, ways of Actions (empty: whatever the account may). */
  authorizations: AccessAuthorization[];
  /** The one Application it works for. */
  applicationId: string;
  /** What it is, for good: `human` (signed in), `artificial-intelligence` or `application` (a key). */
  kind: AccessKind;
}
