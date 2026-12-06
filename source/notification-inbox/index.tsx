"use client";
import { Suspense, use, useState } from "react";
import { classNames } from "@sharadox/web-library/class-name";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type {
  NotificationInboxProperties,
  NotificationView,
} from "@sharadox/account-web-library/notification-inbox/type";

type Shown = Omit<NotificationInboxProperties, "notifications"> & { notifications?: NotificationView[] };

/** The inbox, with its Notifications or (still on their way) one card of skeletons with its buttons disabled. */
function InboxView({ locale, notifications, words, markRead, deleteNotification }: Shown) {
  const run = useScreenAction(locale);
  const [reading, setReading] = useState<string[]>([]);
  const [read, setRead] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<string[]>([]);
  const [deleted, setDeleted] = useState<string[]>([]);
  const text = ACCOUNT_WORDS.notifications;
  const common = ACCOUNT_WORDS.common;
  const without = (id: string) => (ids: string[]) => ids.filter((other) => other !== id);

  const markOne = async (id: string) => {
    setReading((ids) => [...ids, id]);
    const done = await run(() => markRead([id]), common.saved);
    setReading(without(id));
    if (done) setRead((ids) => [...ids, id]);
  };

  const remove = async (id: string) => {
    setDeleting((ids) => [...ids, id]);
    const done = await run(() => deleteNotification(id), common.deleted);
    setDeleting(without(id));
    if (done) setDeleted((ids) => [...ids, id]);
  };

  const card = (notification: NotificationView | undefined) => {
    const id = notification?.id;
    const isRead =
      notification !== undefined && (notification.readAt !== null || read.includes(id!) || reading.includes(id!));
    const busy = id !== undefined && deleting.includes(id);
    return (
      <article
        key={id ?? "loading"}
        className={classNames(styles.item, notification && !isRead && styles.unread)}
        aria-busy={busy || undefined}
      >
        <Card
          action={
            <div className={styles.buttons}>
              {notification && !isRead && (
                <Button look="secondary" icon="check" onClick={() => void markOne(id!)}>
                  {say(text.markRead, locale)}
                </Button>
              )}
              <Button look="secondary" icon="trash" disabled={!notification || busy} onClick={() => void remove(id!)}>
                {say(common.delete, locale)}
              </Button>
            </div>
          }
        >
          <div className={styles.body}>
            <span className={styles.text}>
              {notification ? (
                identifierWord(words, notification.identifier)
              ) : (
                <SkeletonValue width="24ch" label={say(common.loading, locale)} />
              )}
            </span>
            <span className={styles.meta}>
              {notification ? (
                <>
                  <time dateTime={notification.createdAt}>{formatAccountTime(notification.createdAt, locale)}</time>
                  <span className={styles.state}>{say(isRead ? text.read : text.unread, locale)}</span>
                  {reading.includes(id!) && <PendingMark label={say(common.saving, locale)} />}
                  {busy && <PendingMark label={say(common.deleting, locale)} />}
                </>
              ) : (
                <SkeletonValue width="16ch" />
              )}
            </span>
          </div>
        </Card>
      </article>
    );
  };

  const shown = notifications?.filter(({ id }) => !deleted.includes(id));
  return (
    <div className={styles.inbox}>
      {!shown ? (
        card(undefined)
      ) : shown.length === 0 ? (
        <p className={styles.empty}>{say(text.empty, locale)}</p>
      ) : (
        shown.map(card)
      )}
    </div>
  );
}

/** The inbox once the Notifications are there. */
function LoadedInbox({ notifications, ...properties }: NotificationInboxProperties) {
  return <InboxView {...properties} notifications={use(notifications)} />;
}

/**
 * The account's Notifications, one card each, worded by identifier, with when it came and whether it is read (unread ones
 * marked). Mark as Read shows at once with a loader and goes back if refused; Delete shows a loader on the card and
 * takes it away for good once done. The cards show at once; the Notifications stream in.
 *
 * @example
 * <NotificationInbox locale="en" notifications={readNotifications()} words={words} markRead={markRead} deleteNotification={deleteNotification} />
 */
export function NotificationInbox(properties: NotificationInboxProperties) {
  return (
    <Suspense fallback={<InboxView {...properties} notifications={undefined} />}>
      <LoadedInbox {...properties} />
    </Suspense>
  );
}
