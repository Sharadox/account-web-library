import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { UnlockedAccountKey } from "@sharadox/account-web-library/account-key-unlock/type";

export interface EncryptionUnlockProperties {
  locale: AccountLocale;
  /** The product's own origin (`https://calendar.sharadox.com`): the account site on the same branch has the keys. */
  applicationOrigin: string;
  /**
   * Where the key routes (`/api/account/key/…`) are served (the account site on the same branch,
   * `accountSiteAddress(applicationOrigin)`, by default): a site on another domain that serves `answerAccountKey`
   * itself, with its own cookies (application.micaelpires.com), passes its own origin.
   */
  keyOrigin?: string;
  /**
   * The account site that owns the account, for the Set Up Encryption and Account Settings links (the same as
   * `keyOrigin` by default): on another domain, the account site on the paired branch
   * (`https://development.account.sharadox.com`).
   */
  accountOrigin?: string;
  /** Gets the account's keys once opened, for `createFolderClient({ identity: { kind: "account", ...result } })`. */
  onUnlock: (result: UnlockedAccountKey) => void;
}
