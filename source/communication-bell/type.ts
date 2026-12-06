import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ApplicationCommunicationView } from "@sharadox/account-web-library/communication-inbox/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** The latest Communications and how many are unread. */
export interface BellPage {
  communications: ApplicationCommunicationView[];
  unread: number;
}

export interface CommunicationBellProperties {
  locale: AccountLocale;
  /** How many Communications are unread (the badge), on its way. */
  unread: Promise<number>;
  /** The words of Communication identifiers. */
  words: IdentifierWords;
  /** Reads the latest ones (a server action), when the bell opens. */
  load: () => Promise<BellPage>;
  /** Marks these as read, or all of them without ids (a server action around `markApplicationCommunicationRead`). */
  markRead: (ids?: string[]) => Promise<ScreenAnswer>;
  /** Deletes one for good (a server action around `deleteCommunication`). */
  deleteCommunication: (id: string) => Promise<ScreenAnswer>;
  /** The inbox (`accountSectionPath(locale, "communications", "inbox")`). */
  inboxHref: string;
}
