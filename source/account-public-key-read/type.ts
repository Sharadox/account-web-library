/** An account's current public keys, which others wrap folder keys to and check signatures with. */
export interface AccountPublicKey {
  generation: number;
  /** X25519, base64url. */
  encryptionPublicKey: string;
  /** Ed25519, base64url. */
  signingPublicKey: string;
}

/** The public keys (null for an Identifier nobody has or an account without keys, alike), or a wait. */
export type AccountPublicKeyRead =
  { allowed: true; publicKey: AccountPublicKey | null } | { allowed: false; retryAfterSeconds: number };
