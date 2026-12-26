"use client";
import { Suspense, use, useState } from "react";
import { classNames } from "@sharadox/web-library/class-name";
import { Card } from "@sharadox/interface-web-library/card";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type {
  CommunicationInboxProperties,
  ApplicationCommunicationView,
} from "@sharadox/account-web-library/communication-inbox/type";
import { usePagedList } from "@sharadox/account-web-library/paged-list";
import type { Page } from "@sharadox/account-web-library/page/type";

type Shown = Omit<CommunicationInboxProperties, "communications"> & {
  communications?: Page<ApplicationCommunicationView>;
};

/** The inbox, with its Communications or (still on their way) one card of skeletons with its buttons disabled. */
function InboxView({ locale, communications, words, markRead, deleteCommunication, readCommunicationPage }: Shown) {
  const pages = usePagedList(communications, readCommunicationPage, ({ id }) => id);
  const run = useScreenAction(locale);
  const [reading, setReading] = useState<string[]>([]);
  const [read, setRead] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<string[]>([]);
  const [deleted, setDeleted] = useState<string[]>([]);
  const text = ACCOUNT_WORDS.communications;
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
    const done = await run(() => deleteCommunication(id), common.deleted);
    setDeleting(without(id));
    if (done) setDeleted((ids) => [...ids, id]);
  };

  const card = (communication: ApplicationCommunicationView | undefined, key: string = "loading") => {
    const id = communication?.id;
    const isRead =
      communication !== undefined && (communication.readAt !== null || read.includes(id!) || reading.includes(id!));
    const busy = id !== undefined && deleting.includes(id);
    return (
      <article
        key={id ?? key}
        className={classNames(styles.item, communication && !isRead && styles.unread)}
        aria-busy={busy || undefined}
      >
        <Card
          action={
            <div className={styles.buttons}>
              {communication && !isRead && (
                <WayButton
                  way={{ action: "communication", way: "write" }}
                  look="secondary"
                  icon="check"
                  onClick={() => void markOne(id!)}
                >
                  {say(text.markRead, locale)}
                </WayButton>
              )}
              <WayButton
                way={{ action: "communication", way: "delete" }}
                look="secondary"
                icon="trash"
                disabled={!communication || busy}
                onClick={() => void remove(id!)}
              >
                {say(common.delete, locale)}
              </WayButton>
            </div>
          }
        >
          <div className={styles.body}>
            <span className={styles.text}>
              {communication ? (
                identifierWord(words, communication.identifier, communication.applicationIdentifier)
              ) : (
                <SkeletonValue width="24ch" label={say(common.loading, locale)} />
              )}
            </span>
            <span className={styles.meta}>
              {communication ? (
                <>
                  <time dateTime={communication.createdAt}>{formatAccountTime(communication.createdAt, locale)}</time>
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

  const shown = pages.items?.filter(({ id }) => !deleted.includes(id));
  return (
    <div className={styles.inbox}>
      {!shown ? (
        card(undefined)
      ) : shown.length === 0 ? (
        <p className={styles.empty}>{say(text.empty, locale)}</p>
      ) : (
        shown.map((communication) => card(communication))
      )}
      {pages.loading && card(undefined, "next")}
      {pages.sentinel}
    </div>
  );
}

/** The inbox once the Communications are there. */
function LoadedInbox({ communications, ...properties }: CommunicationInboxProperties) {
  return <InboxView {...properties} communications={use(communications)} />;
}

/**
 * The account's Communications, one card each, worded by identifier, with when it came and whether it is read (unread ones
 * marked). Mark as Read shows at once with a loader and goes back if refused; Delete shows a loader on the card and
 * takes it away for good once done. The cards show at once; the Communications stream in, a page at a time (the next
 * as the list's end scrolls near).
 *
 * @example
 * <CommunicationInbox locale="en" communications={readCommunications()} words={words} markRead={markRead} deleteCommunication={deleteCommunication} />
 */
export function CommunicationInbox(properties: CommunicationInboxProperties) {
  return (
    <Suspense fallback={<InboxView {...properties} communications={undefined} />}>
      <LoadedInbox {...properties} />
    </Suspense>
  );
}
