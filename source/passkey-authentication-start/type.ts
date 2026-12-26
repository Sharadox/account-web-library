import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";

/** A passkey sign-in's options, or a wait: too many were started from the address group. */
export type PasskeyAuthenticationStart =
  | { started: true; options: PublicKeyCredentialRequestOptionsJSON }
  | { started: false; reason: "rate-limit"; retryAfterSeconds: number };
