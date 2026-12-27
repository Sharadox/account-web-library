/** One passkey as the Encryption area shows it: whether its device gives PRF, and whether it opens the data now. */
export interface EncryptionPasskey {
  passkeyId: string;
  authenticationMethodId: string;
  createdAt: Date;
  /** Its device gives PRF, so it can open the data once it has a wrap. */
  prf: boolean;
  /** It holds a wrap of the current account key: signing in with it opens the data. */
  opensData: boolean;
}

/**
 * The state of an account's end-to-end encryption, read on the server (none of it opens anything): whether it is set
 * up, its generation, when the recovery phrase was last made, and its passkeys.
 */
export interface EncryptionState {
  accountId: string;
  setUp: boolean;
  /** The current keys' generation; null before the setup. */
  generation: number | null;
  /** When the current recovery phrase was made (set up, or made again); null before the setup. */
  recoveryPhraseMadeAt: Date | null;
  /** The account's passkeys, newest first (the newest 100). */
  passkeys: EncryptionPasskey[];
}
