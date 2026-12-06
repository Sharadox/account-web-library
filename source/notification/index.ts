import type { Kysely } from "kysely";
import type { AccountDatabase } from "@sharadox/account-web-library/account-database/type";
import { isCommunicationEnabled } from "@sharadox/account-web-library/communication-disabled";
import { kindId } from "@sharadox/account-web-library/kind";
import { isSystemIdentifier } from "@sharadox/account-web-library/system-identifier-check";
import type {
  AccountNotification,
  NotificationCreation,
  NotificationDeletion,
  NotificationReading,
} from "@sharadox/account-web-library/notification/type";
import { isUuid } from "@sharadox/account-web-library/uuid-check";

/**
 * Gives an account a Notification (its type, a `notification_type` row added the first time, and when), unless it
 * turned that Communication off.
 *
 * @example
 * await createNotification(database, { accountId, identifier: "punishment-issued" });
 */
export async function createNotification(
  database: Kysely<AccountDatabase>,
  { accountId, identifier, now = Date.now() }: { accountId: string; identifier: string; now?: number },
): Promise<NotificationCreation> {
  if (!isSystemIdentifier(identifier)) return { created: false, reason: "system-identifier-invalid" };
  if (!(await isCommunicationEnabled(database, { accountId, identifier })))
    return { created: false, reason: "disabled" };
  const notificationTypeId = await kindId(database, "notification_type", identifier);
  const notification = await database
    .insertInto("notification")
    .values({ account_id: accountId, notification_type_id: notificationTypeId, created_at: new Date(now) })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { created: true, notificationId: notification.id };
}

/**
 * An account's Notifications, newest first, each with when it was read (null: unread).
 *
 * @example
 * const notifications = await listNotifications(database, { accountId });
 */
export async function listNotifications(
  database: Kysely<AccountDatabase>,
  { accountId }: { accountId: string },
): Promise<AccountNotification[]> {
  const rows = await database
    .selectFrom("notification")
    .innerJoin("notification_type", "notification_type.id", "notification.notification_type_id")
    .leftJoin("notification_read", "notification_read.notification_id", "notification.id")
    .select(["notification.id", "notification_type.identifier", "notification.created_at", "notification_read.read_at"])
    .where("notification.account_id", "=", accountId)
    .orderBy("notification.created_at", "desc")
    .orderBy("notification.id", "desc")
    .execute();
  return rows.map(({ id, identifier, created_at, read_at }) => ({
    id,
    identifier,
    createdAt: created_at,
    readAt: read_at,
  }));
}

const owned = async (database: Kysely<AccountDatabase>, accountId: string, notificationId: string) =>
  isUuid(notificationId) &&
  (await database
    .selectFrom("notification")
    .select("id")
    .where("id", "=", notificationId)
    .where("account_id", "=", accountId)
    .executeTakeFirst()) !== undefined;

/**
 * Marks one of the account's Notifications read (the first time counts).
 *
 * @example
 * await markNotificationRead(database, { accountId, notificationId });
 */
export async function markNotificationRead(
  database: Kysely<AccountDatabase>,
  { accountId, notificationId, now = Date.now() }: { accountId: string; notificationId: string; now?: number },
): Promise<NotificationReading> {
  if (!(await owned(database, accountId, notificationId))) return { read: false, reason: "none" };
  await database
    .insertInto("notification_read")
    .values({ notification_id: notificationId, read_at: new Date(now) })
    .onConflict((conflict) => conflict.column("notification_id").doNothing())
    .execute();
  return { read: true };
}

/**
 * Deletes one of the account's Notifications: nothing of it is kept.
 *
 * @example
 * await deleteNotification(database, { accountId, notificationId });
 */
export async function deleteNotification(
  database: Kysely<AccountDatabase>,
  { accountId, notificationId }: { accountId: string; notificationId: string },
): Promise<NotificationDeletion> {
  if (!(await owned(database, accountId, notificationId))) return { deleted: false, reason: "none" };
  await database.deleteFrom("notification").where("id", "=", notificationId).execute();
  return { deleted: true };
}
