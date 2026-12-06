import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** A Communication the account may get, by identifier, whether it is required (never off) and whether it is on. */
export interface CommunicationView {
  identifier: string;
  required: boolean;
  enabled: boolean;
}

export interface CommunicationListProperties {
  locale: AccountLocale;
  /** Every Communication the Application sends, with whether the account turned it off, on its way. */
  communications: Promise<CommunicationView[]>;
  /** The words of Communication identifiers. */
  words: IdentifierWords;
  /** The server action around `enableCommunication` and `disableCommunication`. */
  setCommunication: (change: { identifier: string; enabled: boolean }) => Promise<ScreenAnswer>;
}
