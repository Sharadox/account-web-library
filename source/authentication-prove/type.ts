import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import type { AuthenticationView } from "@sharadox/account-web-library/authentication-choice/type";

/**
 * Proving one method of an Authentication: a code from an Email or from an Authenticator Application, or a passkey's
 * answer (`response`, from `authenticateWithPasskey` after `startAuthenticationPasskey`).
 */
export interface AuthenticationProof {
  ticket: string;
  reference: string;
  /** An Email's or an Authenticator Application's code. */
  code?: string;
  /** A passkey's answer (`AuthenticationResponseJSON`), checked by `verifyPasskeyAuthentication`. */
  response?: unknown;
  clientAddress: string;
  /** The page's solved proof of work. */
  solution: Solution;
  now?: number;
}

/**
 * The method proven, with the new view (and, proven by a passkey, its account: the person holds it); or why not
 * (`proof`: no valid proof of work; `none`: no code in force, send a new one).
 */
export type AuthenticationProofResult =
  | { status: "proven"; view: AuthenticationView; accountId?: string }
  | { status: "refused"; reason: "proof" | "ticket" | "method" | "incorrect" | "none" }
  | { status: "refused"; reason: "rate-limit"; retryAfterSeconds: number };
