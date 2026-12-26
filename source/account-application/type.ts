import type { ActionWays } from "@sharadox/account-web-library/action/type";
import type { Way } from "@sharadox/account-web-library/way/type";

/** One of the account system's own Actions: a thing, by a noun identifier, and the ways it is done. */
export interface AccountAction {
  identifier: string;
  ways: ActionWays;
}

/** A way of one of the account system's Actions. */
export interface AccountActionWay {
  actionIdentifier: string;
  way: Way;
}
