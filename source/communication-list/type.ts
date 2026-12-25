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

/** A category of Communications, shown as its own card: its title, what it is about, and its Communications in order. */
export interface CommunicationGroup {
  /** The card's title ("Your Work"), in the reader's language. */
  title: string;
  /** What the category is about, in plain words, under the title. */
  description: string;
  /** Its Communications' identifiers, in the order shown (ones the account never gets are left out). */
  identifiers: readonly string[];
}

export interface CommunicationListProperties {
  locale: AccountLocale;
  /** Every Communication the Application sends, with whether the account turned it off, on its way. */
  communications: Promise<Page<CommunicationView>>;
  /** Reads the next page (a server action around `listCommunicationSettings`), as the list's end scrolls near. */
  readCommunicationSettingPage: PageRead<CommunicationView>;
  /** The words of Communication identifiers. */
  words: IdentifierWords;
  /**
   * The site's categories, a card each, before the account's own (Your Account); whatever no category holds shows
   * last, under Other Communications.
   */
  groups?: readonly CommunicationGroup[];
  /** One line per Communication identifier saying what it is, under its name (the account's own come built in). */
  descriptions?: IdentifierWords;
  /** The server action around `enableCommunication` and `disableCommunication`, for one type or one Contact. */
  setCommunication: (change: CommunicationSwitch) => Promise<ScreenAnswer>;
}
