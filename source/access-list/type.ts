import type { AccessType } from "@sharadox/account-web-library/access-type/type";
import type { Way } from "@sharadox/account-web-library/way/type";

/** A specific Authorization of an Access: a way of an Application's Action. */
export interface ListedAccessAction {
  applicationIdentifier: string;
  actionIdentifier: string;
  way: Way;
}

/** An Access as Account Settings lists it. */
export interface ListedAccess {
  id: string;
  createdAt: Date;
  /** Null: never expires. */
  expiresAt: Date | null;
  /** Whether it is the Access this list was asked with. */
  current: boolean;
  /** What it is (its type, which whoever may write it can switch): `human`, `artificial-intelligence` or `application`. */
  type: AccessType;
  /** The one Application it works for. */
  applicationIdentifier: string;
  /** Its specific Authorizations, ways of Actions (empty: whatever the account may). */
  actions: ListedAccessAction[];
}
