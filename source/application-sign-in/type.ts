import type { KeyObject } from "node:crypto";

/** How an application reaches its company's account site. */
export interface ApplicationConfiguration {
  /** The account site's address, without a final slash. */
  issuer: string;
  /** The application's `client_id`. */
  clientKey: string;
  /** What it signs its requests with; its public half is in its declaration. */
  privateKey: KeyObject;
  /** Where people come back to: one of the declared addresses, exactly. */
  redirectAddress: string;
  scope: string[];
  /** What sends its requests (`fetch` by default). */
  send?: typeof fetch;
}

/** A sign-in under way: keep it in a sealed, HttpOnly cookie until the person comes back. */
export interface PendingSignIn {
  state: string;
  nonce: string;
  codeVerifier: string;
  /** The page to come back to. */
  returnPath: string;
  startedAt: number;
}

/** A person signed in on the application: keep it on the server, or in a sealed, HttpOnly cookie. */
export interface ApplicationSession {
  accountId: string;
  /** The account site's session: end this one when it says so. */
  sessionId: string | null;
  name: string | null;
  identifier: string | null;
  accessToken: string;
  refreshToken: string;
  /** When the access token stops working (milliseconds since 1970). */
  expiresAt: number;
}

export type ApplicationSignInResult =
  | { signedIn: true; session: ApplicationSession; returnPath: string }
  | {
      signedIn: false;
      reason:
        | "state"
        | "issuer"
        | "token"
        | "unavailable"
        | "refused"
        | "invalid_grant"
        | "login_required"
        | "consent_required"
        | "access_denied";
    };

export type ApplicationRefresh =
  | { refreshed: true; session: ApplicationSession }
  /** `ended`: sign in again. `unavailable`: try again soon. */
  | { refreshed: false; reason: "ended" | "unavailable" };

export type ApplicationAccess =
  | { active: false }
  | {
      active: true;
      accountId: string;
      /** The person an agent belongs to; null for people. */
      ownerId: string | null;
      /** Who acts for the account; null for an agent acting alone. */
      clientKey: string | null;
      permissions: Set<string>;
    };
