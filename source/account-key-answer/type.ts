import type { AccountServer } from "@sharadox/account-web-library/account-server/type";

/** What `answerAccountKey` needs from the account site's catch-all route. */
export interface AccountKeyAnswerContext {
  /**
   * The account site's account system (its database, root secret, limits, and `relyingParty`: the domain, with the
   * products' origins among its origins, `passkeyRelyingParty({ address, name, origins: productOrigins(…) })`).
   */
  server: AccountServer;
  /** The segments after `/api/account/key/` (`["device-share", "read"]`). */
  path: readonly string[];
  /** The exact origins a change may come from: the account site's own and `productOrigins` on the same branch. */
  origins: readonly string[];
  /** The account site's session cookies on this environment (`readCallerAccess`). */
  cookieNames?: { access: string; current: string } | undefined;
  /** The Application of the Bearer tokens accepted (the account site's). */
  applicationIdentifier: string;
  /** The account site's Application (the session cookie's sign-ins). */
  parentApplicationIdentifier: string;
  /** The visitor's address, for the passkey limit. */
  clientAddress: string;
  now?: number;
}
