import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { UnlockedAccountKey } from "@sharadox/account-web-library/account-key-unlock/type";

export interface EncryptionUnlockProperties {
  locale: AccountLocale;
  /** The product's own origin (`https://calendar.sharadox.com`): the account site on the same branch has the keys. */
  applicationOrigin: string;
  /** Gets the account's keys once opened, for `createFolderClient({ identity: { kind: "account", ...result } })`. */
  onUnlock: (result: UnlockedAccountKey) => void;
}
