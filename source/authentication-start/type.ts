import type { AuthenticationView } from "@sharadox/account-web-library/authentication-choice/type";

/**
 * An Authentication started (its first view; with a passkey, its options too), or a malformed Identifier or Email, no
 * valid proof of work, passkeys not set up on this server (`passkey`), or too many passkey sign-ins from the address
 * group (`rate-limit`).
 */
export type AuthenticationStart =
  | { status: "started"; view: AuthenticationView }
  | { status: "refused"; reason: "identifier" | "address" | "proof" | "passkey" }
  | { status: "refused"; reason: "rate-limit"; retryAfterSeconds: number };

/** An Action's Authentication started (its first view), or no valid proof of work. */
export type ActionAuthenticationStart =
  { status: "started"; view: AuthenticationView } | { status: "refused"; reason: "proof" };
