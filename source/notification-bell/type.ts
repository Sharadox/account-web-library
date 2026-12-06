import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { IdentifierWords } from "@sharadox/account-web-library/identifier-words/type";
import type { NotificationView } from "@sharadox/account-web-library/notification-inbox/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** The latest Notifications and how many are unread. */
export interface BellPage {
  notifications: NotificationView[];
  unread: number;
}

export interface NotificationBellProperties {
  locale: AccountLocale;
  /** How many Notifications are unread (the badge), on its way. */
  unread: Promise<number>;
  /** The words of Notification identifiers. */
  words: IdentifierWords;
  /** Reads the latest ones (a server action), when the bell opens. */
  load: () => Promise<BellPage>;
  /** Marks these as read, or all of them without ids (a server action around `markNotificationRead`). */
  markRead: (ids?: string[]) => Promise<ScreenAnswer>;
  /** Deletes one for good (a server action around `deleteNotification`). */
  deleteNotification: (id: string) => Promise<ScreenAnswer>;
  /** The inbox (`accountSectionPath(locale, "notifications", "inbox")`). */
  inboxHref: string;
}
