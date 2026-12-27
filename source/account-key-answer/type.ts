import type { AccountServer } from "@sharadox/account-web-library/account-server/type";

/** What `answerAccountKey` needs from the product's catch-all route. */
export interface AccountKeyAnswerContext {
  /**
   * The account system on the product's server (its database, root secret, limits, and `relyingParty`: the domain,
   * with the product's own origin among its origins, `passkeyRelyingParty`).
   */
  server: AccountServer;
  /** The segments after `/api/account/key/` (`["device-share", "read"]`). */
  path: readonly string[];
  /** The exact origins a change may come from with the cookie (the product's own, on this environment). */
  origins: readonly string[];
  /** The account site's session cookies on this environment (`readCallerAccess`). */
  cookieNames?: { access: string; current: string } | undefined;
  /** The product's own Application (its Bearer tokens). */
  applicationIdentifier: string;
  /** The account site's Application (the session cookie's sign-ins). */
  parentApplicationIdentifier: string;
  /** The visitor's address, for the passkey limit. */
  clientAddress: string;
  now?: number;
}
