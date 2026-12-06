import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type { KeyWords } from "@sharadox/account-web-library/key-words/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** A Notification as the browser gets it (`listNotifications`, its dates as ISO strings): unread while `readAt` is null. */
export interface NotificationView {
  id: string;
  /** Its words come from `words`, by key. */
  key: string;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationInboxProperties {
  locale: AccountLocale;
  /** The account's Notifications, newest first, on their way. */
  notifications: Promise<NotificationView[]>;
  /** The words of Notification keys. */
  words: KeyWords;
  /** The server action around `markNotificationRead`, for these Notifications. */
  markRead: (ids: string[]) => Promise<ScreenAnswer>;
  /** The server action around `deleteNotification` (deleted for good). */
  deleteNotification: (id: string) => Promise<ScreenAnswer>;
}
