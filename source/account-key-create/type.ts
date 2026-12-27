import type { AccountKeyPasskeyWrap } from "@sharadox/account-web-library/account-key-read/type";

/** What a client sends to set up encryption, every value made and sealed in the client. */
export interface AccountKeyCreate {
  accountId: string;
  /** X25519, 32 bytes, base64url. */
  encryptionPublicKey: string;
  /** Ed25519, 32 bytes, base64url. */
  signingPublicKey: string;
  /** The private keys sealed under the account key (`e2e1.…`). */
  privateKeyCiphertext: string;
  /** The account key wrapped by the recovery phrase (`e2e1.…`): required, as a passkey alone goes with its device. */
  recoveryWrappedKey: string;
  /** The account key wrapped by the PRF output of the passkey just used, when there is one. */
  passkeyWrap?: AccountKeyPasskeyWrap;
  now?: number;
}

/**
 * The setup stored (the first generation), or why not: `invalid` (a value without its shape), `passkey` (not one of
 * the account's passkeys giving PRF), `exists` (encryption is set up already).
 */
export type AccountKeyCreated =
  { created: true; accountKeyId: string; generation: 1 } | { created: false; reason: "invalid" | "passkey" | "exists" };
