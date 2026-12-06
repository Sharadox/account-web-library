import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** A Communication as the browser gets it (`listApplicationCommunications`, its dates as ISO strings): unread while `readAt` is null. */
export interface ApplicationCommunicationView {
  id: string;
  /** Its words come from `words`, by identifier. */
  identifier: string;
  createdAt: string;
  readAt: string | null;
}

export interface CommunicationInboxProperties {
  locale: AccountLocale;
  /** The account's Communications, newest first, on their way. */
  communications: Promise<ApplicationCommunicationView[]>;
  /** The words of Communication identifiers. */
  words: IdentifierWords;
  /** The server action around `markApplicationCommunicationRead`, for these Communications. */
  markRead: (ids: string[]) => Promise<ScreenAnswer>;
  /** The server action around `deleteCommunication` (deleted for good). */
  deleteCommunication: (id: string) => Promise<ScreenAnswer>;
}
