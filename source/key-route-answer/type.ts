import type { AccountServer } from "@sharadox/account-web-library/account-server/type";

/** A key route's answer: done with its result, or refused with the reason (and the wait, for `rate-limit`). */
export type KeyRouteResult =
  { status: "done"; result: unknown } | { status: "refused"; reason: string; retryAfterSeconds?: number };

export interface KeyRouteOptions {
  server: AccountServer;
  /** The route's path after `/api/`, split at `/` (a catch-all route's segments: `["account", "key", "read"]`). */
  path: readonly string[];
  /**
   * The exact origins that may call with the site's cookies (the domain's sites on this environment, the account site
   * included); a request with a Bearer token needs none.
   */
  origins: readonly string[];
  /** The Access token of the site's own cookie, when the request carries one (the site reads its cookie names). */
  cookieToken?: string;
  /** The visitor's address (`clientAddress(request.headers)`), for the passkey sign-in's limit. */
  clientAddress: string;
  /** The Application whose Accesses and Actions decide (default: the server's own). */
  applicationIdentifier?: string;
  now?: number;
}
