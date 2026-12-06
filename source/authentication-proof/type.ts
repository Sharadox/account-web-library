import type { AuthenticationView } from "@sharadox/account-web-library/authentication-choice/type";

/** Proving one method of an Authentication: a code from an Email or from an Authenticator Application. */
export interface AuthenticationProof {
  ticket: string;
  reference: string;
  code: string;
  clientAddress: string;
  now?: number;
}

/** The method proven, with the new view; or why not (`none`: no code in force, send a new one). */
export type AuthenticationProofResult =
  | { status: "proven"; view: AuthenticationView }
  | { status: "refused"; reason: "ticket" | "method" | "incorrect" | "none" }
  | { status: "refused"; reason: "rate-limit"; retryAfterSeconds: number };
