/** `count` bytes of `value`, in base64url without padding. */
const bytes = (count: number, value: number) => Buffer.alloc(count, value).toString("base64url");

/** A value sealed end to end (`e2e1.<key identifier>.<nonce>.<ciphertext and tag>`) as a client would send it. */
export function testSealed(keyIdentifier: string, length = 48, value = 3): string {
  return `e2e1.${keyIdentifier}.${bytes(12, 1)}.${bytes(length, value)}`;
}

/**
 * Values shaped like what a client sends when it sets up encryption (public keys, its private keys sealed, the
 * account key wrapped by the recovery phrase and by a passkey with its salt), for tests: the server only checks
 * shapes, so random-looking bytes do.
 *
 * @example
 * await createAccountKey(database, { accountId, ...TEST_ACCOUNT_KEY });
 */
export const TEST_ACCOUNT_KEY = {
  encryptionPublicKey: bytes(32, 5),
  signingPublicKey: bytes(32, 6),
  privateKeyCiphertext: testSealed("account", 240),
  recoveryWrappedKey: testSealed("recovery"),
  salt: bytes(32, 7),
  wrappedKey: testSealed("passkey"),
} as const;

/**
 * The part of `TEST_ACCOUNT_KEY` a setup sends besides a passkey wrap: public keys, sealed private keys and the
 * recovery wrap.
 *
 * @example
 * await createAccountKey(database, { accountId, ...TEST_ACCOUNT_SETUP });
 */
export const TEST_ACCOUNT_SETUP = {
  encryptionPublicKey: TEST_ACCOUNT_KEY.encryptionPublicKey,
  signingPublicKey: TEST_ACCOUNT_KEY.signingPublicKey,
  privateKeyCiphertext: TEST_ACCOUNT_KEY.privateKeyCiphertext,
  recoveryWrappedKey: TEST_ACCOUNT_KEY.recoveryWrappedKey,
} as const;
