import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";

/**
 * A passkey method's sign-in options (for `authenticateWithPasskey`), or why not: no valid proof of work, a ticket
 * that isn't intact, a method that isn't a passkey of this Authentication (or no `relyingParty` on the server), or too
 * many passkey sign-ins from the address group.
 */
export type AuthenticationPasskeyStart =
  | { status: "started"; options: PublicKeyCredentialRequestOptionsJSON }
  | { status: "refused"; reason: "proof" | "ticket" | "method" }
  | { status: "refused"; reason: "rate-limit"; retryAfterSeconds: number };
