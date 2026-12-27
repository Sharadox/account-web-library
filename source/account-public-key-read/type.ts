/**
 * An account's current public keys, which others wrap folder keys to and check signatures with, with what a person
 * compares before sharing: its Identifier (the handle people share) and the keys' fingerprint. Never its Name: that is
 * personal data, and the handle is what people share with.
 */
export interface AccountPublicKey {
  /** The account's id: what a product shares to (`{ kind: "account", identifier: accountId }`). */
  accountId: string;
  /** The account's Identifier, as it chose it. */
  identifier: string;
  generation: number;
  /** X25519, base64url. */
  encryptionPublicKey: string;
  /** Ed25519, base64url. */
  signingPublicKey: string;
  /** end-to-end-encryption-web-library's `fingerprint` of the two keys (8 groups of 4 hexadecimal characters). */
  fingerprint: string;
}

/** Which account: by its Identifier (without regard to case) or by its id. */
export type AccountPublicKeyLookup = { identifier: string } | { account: string };

/** The public keys (null for an Identifier nobody has or an account without keys, alike), or a wait. */
export type AccountPublicKeyRead =
  { allowed: true; publicKey: AccountPublicKey | null } | { allowed: false; retryAfterSeconds: number };
