import type { AuthenticationView } from "@sharadox/account-web-library/authentication-choice/type";

/** An Authentication started (its first view), or a malformed Identifier or Email, or no valid proof of work. */
export type AuthenticationStart =
  { status: "started"; view: AuthenticationView } | { status: "refused"; reason: "identifier" | "address" | "proof" };

/** An Action's Authentication started (its first view), or no valid proof of work. */
export type ActionAuthenticationStart =
  { status: "started"; view: AuthenticationView } | { status: "refused"; reason: "proof" };
