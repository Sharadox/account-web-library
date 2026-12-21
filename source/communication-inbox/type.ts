import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";
import type { Page } from "@sharadox/account-web-library/page/type";
import type { PageRead } from "@sharadox/account-web-library/paged-list/type";

/** A Communication as the browser gets it (`listApplicationCommunications`, its dates as ISO strings): unread while `readAt` is null. */
export interface ApplicationCommunicationView {
  id: string;
  /** The Application it is in: its words are looked up as `"<application identifier>.<identifier>"` first. */
  applicationIdentifier: string;
  /** Its words come from `words`, by identifier. */
  identifier: string;
  createdAt: string;
  readAt: string | null;
}

export interface CommunicationInboxProperties {
  locale: AccountLocale;
  /** The account's Communications, newest first, on their way. */
  communications: Promise<Page<ApplicationCommunicationView>>;
  /** Reads the next page (a server action around `listApplicationCommunications`), as the list's end scrolls near. */
  readCommunicationPage: PageRead<ApplicationCommunicationView>;
  /** The words of Communication identifiers. */
  words: IdentifierWords;
  /** The server action around `markApplicationCommunicationRead`, for these Communications. */
  markRead: (ids: string[]) => Promise<ScreenAnswer>;
  /** The server action around `deleteCommunication` (deleted for good). */
  deleteCommunication: (id: string) => Promise<ScreenAnswer>;
}
