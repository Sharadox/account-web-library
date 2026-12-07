import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageRead } from "@sharadox/account-web-library/paged-list/type";

/** One of the account's Contacts, and whether a Communication goes to it. */
export interface CommunicationContactView {
  contactId: string;
  address: string;
  enabled: boolean;
}

/**
 * A Communication the account may get, by identifier, whether it is required (never off), and whether it is on in
 * the Application (null: never sent there) and for each Contact (null: never sent to Contacts).
 */
export interface CommunicationView {
  identifier: string;
  required: boolean;
  application: boolean | null;
  contacts: CommunicationContactView[] | null;
}

/** Turning a Communication on or off, in the Application or for one of the account's Contacts. */
export type CommunicationSwitch = { identifier: string; enabled: boolean } & (
  { type: "application" } | { type: "contact"; contactId: string }
);

export interface CommunicationListProperties {
  locale: AccountLocale;
  /** Every Communication the Application sends, with whether the account turned it off, on its way. */
  communications: Promise<Page<CommunicationView>>;
  /** Reads the next page (a server action around `listCommunicationSettings`), as the list's end scrolls near. */
  readCommunicationSettingPage: PageRead<CommunicationView>;
  /** The words of Communication identifiers. */
  words: IdentifierWords;
  /** The server action around `enableCommunication` and `disableCommunication`, for one type or one Contact. */
  setCommunication: (change: CommunicationSwitch) => Promise<ScreenAnswer>;
}
