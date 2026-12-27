import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import type { AccountKey } from "@sharadox/account-web-library/account-key-read/type";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { ScreenAnswer, ScreenRefusal } from "@sharadox/account-web-library/screen-action/type";

/** An account's keys as its client holds them once opened: the account key, in memory only. */
export interface EncryptionAccount {
  accountId: string;
  generation: number;
  /** 32 bytes that never leave the browser unwrapped. */
  accountKey: Uint8Array;
}

/** What the server keeps of new keys (end-to-end-encryption-web-library's `AccountKeyRecord`). */
export interface EncryptionAccountRecord {
  generation: number;
  encryptionPublicKey: string;
  signingPublicKey: string;
  privateKeyCiphertext: string;
}

/**
 * The browser's end-to-end encryption, given by the site from `@sharadox/end-to-end-encryption-web-library` (its
 * functions of these names: `createAccount`, `createRecoveryPhrase`, `wrapAccountKeyWithRecoveryPhrase`,
 * `wrapAccountKeyWithPasskey`, `unwrapAccountKeyWithPasskey`, `unwrapAccountKeyWithRecoveryPhrase`).
 */
export interface EncryptionFunctions {
  createAccount(input: {
    accountId: string;
    generation?: number;
  }): Promise<{ account: EncryptionAccount; record: EncryptionAccountRecord }>;
  createRecoveryPhrase(): string;
  wrapAccountKeyWithRecoveryPhrase(input: {
    accountKey: Uint8Array;
    phrase: string;
    accountId: string;
  }): Promise<string>;
  wrapAccountKeyWithPasskey(input: {
    accountKey: Uint8Array;
    prfOutput: Uint8Array;
    accountId: string;
    passkeyId: string;
  }): Promise<{ salt: string; wrappedKey: string }>;
  unwrapAccountKeyWithPasskey(input: {
    salt: string;
    wrappedKey: string;
    prfOutput: Uint8Array;
    accountId: string;
    passkeyId: string;
  }): Promise<Uint8Array>;
  unwrapAccountKeyWithRecoveryPhrase(input: {
    wrappedKey: string;
    phrase: string;
    accountId: string;
  }): Promise<Uint8Array>;
}

/** One passkey in the Encryption area (`EncryptionPasskey` with its date as an ISO string). */
export interface EncryptionScreenPasskey {
  passkeyId: string;
  authenticationMethodId: string;
  createdAt: string;
  prf: boolean;
  opensData: boolean;
}

/** The Encryption area's state (`readEncryptionState`, dates as ISO strings). */
export interface EncryptionScreenState {
  accountId: string;
  setUp: boolean;
  generation: number | null;
  recoveryPhraseMadeAt: string | null;
  passkeys: EncryptionScreenPasskey[];
}

export interface EncryptionPanelProperties {
  locale: AccountLocale;
  /** The Application's name ("Sharadox"), in the recovery phrase's warning. */
  applicationName: string;
  /** The keys' state, read on the server, on its way. */
  state: Promise<EncryptionScreenState>;
  /** The browser's end-to-end encryption (default: end-to-end-encryption-web-library's own functions; tests pass fakes). */
  encryption?: EncryptionFunctions;
  /** The server action around `readAccountKey` (what the client unlocks), or refused. */
  readAccountKey: () => Promise<AccountKey | ScreenRefusal>;
  /** The server action around `createAccountKey` (refusals `invalid`, `passkey`, `exists`). */
  createAccountKey: (input: {
    encryptionPublicKey: string;
    signingPublicKey: string;
    privateKeyCiphertext: string;
    recoveryWrappedKey: string;
  }) => Promise<ScreenAnswer>;
  /** The server action around `setAccountKeyRecovery`. */
  setAccountKeyRecovery: (wrappedKey: string) => Promise<ScreenAnswer>;
  /** The server action around `addAccountKeyPasskeyWrap`. */
  addAccountKeyPasskeyWrap: (input: { passkeyId: string; salt: string; wrappedKey: string }) => Promise<ScreenAnswer>;
  /** The server action around `startPasskeyUnlock` (only `passkeyId`, when given, may answer). */
  startPasskeyUnlock: (input: {
    passkeyId?: string;
  }) => Promise<{ options: PublicKeyCredentialRequestOptionsJSON } | ScreenRefusal>;
  /** The server action around `verifyPasskeyUnlock`: the passkey that answered. */
  verifyPasskeyUnlock: (response: unknown) => Promise<{ passkeyId: string } | ScreenRefusal>;
  /** Called with the account's keys once opened on this device (kept in memory only). */
  onUnlock?: (account: EncryptionAccount) => void;
  /** Called when this device is locked again. */
  onLock?: () => void;
}
