import type { AccessType } from "@sharadox/account-web-library/access-type/type";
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
  /** What it is (its type, which whoever may write it can switch): `human`, `artificial-intelligence` or `application`. */
  type: AccessType;
  /**
   * Present (true) when it may do no Action at all, whatever its account's Roles (`access_no_action`): an
   * Application's own Access from `client_credentials`, which only sends Communications (`answerCommunicationSend`).
   */
  noAction?: true;
}
