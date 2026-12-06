/** What creating a Notification came to (`disabled`: the account turned that Communication off). */
export type NotificationCreation =
  { created: true; notificationId: string } | { created: false; reason: "disabled" | "key-invalid" };

/** A Notification of an account: unread while `readAt` is null. Its words come from internationalization, by key. */
export interface AccountNotification {
  id: string;
  key: string;
  createdAt: Date;
  readAt: Date | null;
}

/** What marking a Notification read came to (`none`: not the account's, or no such Notification). */
export type NotificationReading = { read: true } | { read: false; reason: "none" };

/** What deleting a Notification came to. */
export type NotificationDeletion = { deleted: true } | { deleted: false; reason: "none" };
