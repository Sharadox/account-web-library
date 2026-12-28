import type { Keypairs } from "@sharadox/end-to-end-encryption-web-library/keypair-create/type";

/** How to open the account key: a passkey of the account's, its recovery phrase, or this device kept unlocked. */
export type AccountKeyUnlockMethod = "passkey" | "recovery-phrase" | "device";

/** Where the account's key routes are, and how to call them. */
export interface AccountKeyRouteOptions {
  /**
   * The account site's origin on the same branch (`accountSiteAddress(location.origin)`:
   * `https://account.sharadox.com` from `https://calendar.sharadox.com`), whose `/api/account/key/…` routes
   * `answerAccountKey` answers, with this product's origin among those it allows.
   */
  origin: string;
  /** An Access token for a program (sent as `Authorization: Bearer`); a browser leaves it out and sends its cookies. */
  token?: string;
  /** The `fetch` to use (the platform's by default). */
  fetch?: typeof fetch;
}

/** What `unlockAccountKey` takes. */
export interface AccountKeyUnlockOptions extends AccountKeyRouteOptions {
  method: AccountKeyUnlockMethod;
  /** The recovery phrase as typed (`recovery-phrase` only). */
  phrase?: string;
  /** Keep This Device Unlocked: wrap the key for this device and this Access (not for `device`, which already is). */
  keepUnlocked?: boolean;
}

/** The account unlocked: exactly the identity `createFolderClient({ identity: { kind: "account", ...this } })` takes. */
export interface UnlockedAccountKey {
  /**
   * The folder identity's identifier for an account: its id, never its Identifier (the name people type), so
   * renaming the Identifier never breaks a wrap or a membership.
   */
  identifier: string;
  keypairs: Keypairs;
}

/**
 * Why nothing opened: `access` (not signed in), `not-set-up` (no encryption yet: set it up in the account site's
 * Encryption area), `canceled` (the person closed the passkey ceremony: nothing to say), `passkey` (the passkey app
 * couldn't use the passkey, or the passkey can't open the data), `phrase` (not the
 * recovery phrase), `device` (this device isn't kept unlocked for this sign-in), `refused` (the server refused or
 * couldn't be reached).
 */
export type AccountKeyUnlockReason = "access" | "not-set-up" | "canceled" | "passkey" | "phrase" | "device" | "refused";
