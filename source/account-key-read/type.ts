/** A passkey's wrap of the account key: the salt its PRF output goes through HKDF with, and the wrapped key. */
export interface AccountKeyPasskeyWrap {
  passkeyId: string;
  salt: string;
  wrappedKey: string;
}

/**
 * An account's current keys as its client needs them to unlock: the generation, the public keys, the private keys
 * sealed under the account key, and the account key wrapped by the recovery phrase (null while none is set up) and by
 * each passkey. Nothing in it opens without the phrase or a passkey.
 */
export interface AccountKey {
  accountKeyId: string;
  generation: number;
  encryptionPublicKey: string;
  signingPublicKey: string;
  privateKeyCiphertext: string;
  recoveryWrappedKey: string | null;
  passkeyWraps: AccountKeyPasskeyWrap[];
}
