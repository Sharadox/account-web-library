import type { AuthenticationView } from "@sharadox/account-web-library/authentication-choice/type";

/** An Authentication started (its first view), or a malformed Identifier or Email. */
export type AuthenticationStart =
  { status: "started"; view: AuthenticationView } | { status: "refused"; reason: "identifier" | "address" };
