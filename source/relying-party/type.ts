import type { AccountServer } from "@sharadox/account-web-library/account-server/type";
import type { DeploymentEnvironment } from "@sharadox/account-web-library/deployment-environment/type";

/**
 * What the relying party needs of an account server: the shared database (the account schema) and, for the code
 * exchange's rate limit, a root secret and the limits. A whole `AccountServer` is one.
 */
export type RelyingPartyServer = Pick<AccountServer, "database" | "secret" | "limits">;

/** The browser's cookies as a request gives them: Next.js's `cookies()`, `request.cookies`, or any `get(name)`. */
export interface CookieReader {
  get(name: string): { value: string } | undefined;
}

/** What starting a sign-in takes. */
export interface SignInStart {
  /** This site's Application on the account site (`client_id`). */
  applicationIdentifier: string;
  /** The account site's origin on the paired branch (`https://account.sharadox.com`). */
  authorizationAddress: string;
  /** This site's callback (`redirect_uri`), one of its Application's registered return addresses. */
  returnAddress: string;
  /** The language of the account site's pages (`en`, `pt`). */
  locale: string;
  /** Where to go once signed in: a path of this site or an address of an allowed origin (checked at completion). */
  back: string;
  /** At least 32 random characters, server only, sealing the ticket. */
  sealKey: string;
  now?: number;
}

/** Where to send the browser, and the ticket cookie to set on the way. */
export interface SignInStarted {
  /** The account site's authorization page with the request (307 there). */
  location: string;
  /** The `Set-Cookie` header of the sealed ticket (host-only, 10 minutes). */
  ticketCookie: string;
}

/** What the sealed ticket carries between the start and the callback. */
export interface SignInTicket {
  state: string;
  codeVerifier: string;
  applicationIdentifier: string;
  returnAddress: string;
  back: string;
  locale: string;
}

/** What completing a sign-in takes (the callback route's request and the site's configuration). */
export interface SignInCompleteInput {
  /** The callback's whole address, with the account site's `code` and `state` (or `error`). */
  url: string;
  /** The browser's cookies: the ticket, and the Accesses already on it. */
  cookies: CookieReader;
  sealKey: string;
  applicationIdentifier: string;
  /** Required when the Application has a secret (a confidential Application). */
  applicationSecret?: string | undefined;
  /** This site's callback, as at the start. */
  returnAddress: string;
  /** The site's domain for the Access cookies (`micaelpires.com`), undefined for host-only (a local server). */
  cookieDomain: string | undefined;
  environment: DeploymentEnvironment;
  /** The exact https origins the browser may go back to (the site's own hosts on the same branch). */
  allowedBackOrigins: readonly string[];
  /** Where to go when the back address isn't allowed, and after a refusal. */
  home: string;
  /** The requester's IP address, for the exchange's rate limit. */
  clientAddress: string;
  now?: number;
}

/** Why a sign-in couldn't complete. */
export type SignInRefusal =
  "ticket" | "state" | "denied" | "code" | "application" | "secret" | "rate-limit" | "unavailable";

/** What completing a sign-in came to: always the `Set-Cookie` headers to send and where to go. */
export type SignInCompletion =
  | { signedIn: true; accessId: string; accountId: string; back: string; setCookies: string[] }
  | { signedIn: false; reason: SignInRefusal; retryAfterSeconds?: number; back: string; setCookies: string[] };

/** What reading the browser's sign-ins takes. */
export interface SignedInRead {
  cookies: CookieReader;
  environment: DeploymentEnvironment;
  /** This site's Application: an Access of any other is no sign-in here. */
  applicationIdentifier: string;
  now?: number;
}

/** What signing out takes. */
export interface SignOutInput extends SignedInRead {
  cookieDomain: string | undefined;
  /** Every account on the browser at once (Sign Out of All Accounts); else the one in use. */
  all?: boolean;
}

/** What signing out came to: whether an Access was deleted, and the `Set-Cookie` headers to send. */
export interface SignOutResult {
  signedOut: boolean;
  setCookies: string[];
}
