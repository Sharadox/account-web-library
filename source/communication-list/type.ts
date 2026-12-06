import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** A Communication the account may get, by key, and whether it is on. */
export interface CommunicationView {
  key: string;
  enabled: boolean;
}

export interface CommunicationListProperties {
  locale: AccountLocale;
  /** Every Communication the Application sends, with whether the account turned it off, on its way. */
  communications: Promise<CommunicationView[]>;
  /** The words of Communication keys. */
  words: KeyWords;
  /** The server action around `enableCommunication` and `disableCommunication`. */
  setCommunication: (change: { key: string; enabled: boolean }) => Promise<ScreenAnswer>;
}
