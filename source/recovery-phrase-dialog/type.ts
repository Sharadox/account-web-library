import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";

export interface RecoveryPhraseDialogProperties {
  locale: AccountLocale;
  /** The Application's name ("Sharadox"): who can't recover the data. */
  applicationName: string;
  open: boolean;
  /** The 24 words, space-separated (end-to-end-encryption-web-library's `createRecoveryPhrase`). */
  phrase: string;
  /** Saves what the phrase wraps; true once saved (the dialog then closes), false to stay. */
  onSave: () => Promise<boolean>;
  onClose: () => void;
}
