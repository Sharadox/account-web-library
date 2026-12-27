import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";

/** A test authenticator's signature algorithm: ES256 (P-256), or post-quantum ML-DSA at one of its three levels. */
export type TestPasskeyAlgorithm = "es256" | "ml-dsa-44" | "ml-dsa-65" | "ml-dsa-87";

/** What a test authenticator's answers can be made to get wrong or carry, to test refusals. */
export interface TestPasskeyOptions {
  /** The page's origin the browser reports (default: `https://example.com`). */
  origin?: string;
  /** The relying party the authenticator signs for (default: `example.com`). */
  relyingPartyIdentifier?: string;
  /** Whether the person was verified (default: true). */
  userVerified?: boolean;
  /** What the client says of PRF: `{ enabled: true }` at registration, `{ results: … }` when it leaks the output. */
  prf?: Record<string, unknown>;
  /** The transports the browser reports. */
  transports?: string[];
  /** Overrides the signature counter the authenticator reports. */
  signCount?: number;
}

/** A software WebAuthn authenticator holding one credential (ES256 or ML-DSA), for tests. */
export interface TestPasskey {
  /** The credential's id, base64url. */
  credentialIdentifier: string;
  /** A registration answer (attestation `none`) to the challenge of `startPasskeyRegistration`'s options. */
  register(challenge: string, options?: TestPasskeyOptions): RegistrationResponseJSON;
  /** An assertion to the challenge of `startPasskeyAuthentication`'s options; each one counts up. */
  authenticate(challenge: string, options?: TestPasskeyOptions): AuthenticationResponseJSON;
}
