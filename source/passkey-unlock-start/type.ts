import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";

/**
 * The options of a signed-in account's passkey ceremony (to open its encrypted data), or why not: no passkey to ask
 * (none of its own, or no relying party), or too many from the address group.
 */
export type PasskeyUnlockStart =
  | { status: "started"; options: PublicKeyCredentialRequestOptionsJSON }
  | { status: "refused"; reason: "passkey" }
  | { status: "refused"; reason: "rate-limit"; retryAfterSeconds: number };
