"use client";
import Link from "next/link";
import { Suspense, use, useEffect, useId, useRef, useState } from "react";
import { Icon } from "@sharadox/icon-web-library/icon";
import { classNames } from "@sharadox/web-library/class-name";
import { Skeleton } from "@sharadox/interface-web-library/skeleton";
import { useToast } from "@sharadox/interface-web-library/toast";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import styles from "./index.module.scss";
import type { BellPage, CommunicationBellProperties } from "@sharadox/account-web-library/communication-bell/type";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";

/** Hands the unread count to the bell once it is there (and again whenever a new one comes); draws nothing. */
function UnreadCount({ unread, onCount }: { unread: Promise<number>; onCount: (count: number) => void }) {
  const count = use(unread);
  useEffect(() => onCount(count), [count, onCount]);
  return null;
}

/**
 * The bell beside the Avatar: a badge with how many Communications are unread (it shows at once, the badge streams
 * in), opening the latest (loaded when it opens, with a skeleton meanwhile), each worded by its identifier, to mark as read
 * or delete, "Mark All as Read", and the inbox. Every change shows at once and goes back, saying why, if refused. It
 * is one bell from the start: opened while its count is still on its way, it stays open as the count comes in.
 *
 * @example
 * <CommunicationBell locale="en" unread={countUnread()} words={words} load={load} markRead={markRead} deleteCommunication={deleteCommunication} inboxHref="/en/communications#inbox" />
 */
export function CommunicationBell({
  locale,
  unread,
  words,
  load,
  markRead,
  deleteCommunication,
  inboxHref,
}: CommunicationBellProperties) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<BellPage | null>(null);
  const [count, setCount] = useState(0);
  const panel = useId();
  const root = useRef<HTMLDivElement>(null);
  const { notify } = useToast();
  const text = ACCOUNT_WORDS.bell;

  useEffect(() => {
    if (!open) return;
    let current = true;
    void load().then((loaded) => {
      if (!current) return;
      setPage(loaded);
      setCount(loaded.unread);
    });
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const identifier = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", identifier);
    return () => {
      current = false;
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", identifier);
    };
  }, [open, load]);

  /** Shows a change at once, runs it, and takes it back (saying why) if refused. */
  const change = async (next: BellPage, action: () => Promise<ScreenAnswer>) => {
    const before = { page, count };
    setPage(next);
    setCount(next.unread);
    const refusal = await action();
    if (!refusal) return;
    setPage(before.page);
    setCount(before.count);
    notify(explainRefusal(refusal, locale), "error");
  };

  const read = (shown: BellPage, ids?: string[]) => {
    const at = new Date().toISOString();
    const marked = shown.communications.filter(({ id, readAt }) => !readAt && (!ids || ids.includes(id))).length;
    return change(
      {
        unread: Math.max(0, shown.unread - marked),
        communications: shown.communications.map((communication) =>
          !ids || ids.includes(communication.id)
            ? { ...communication, readAt: communication.readAt ?? at }
            : communication,
        ),
      },
      () => markRead(ids),
    );
  };

  const drop = (shown: BellPage, id: string, wasUnread: boolean) =>
    change(
      {
        unread: wasUnread ? Math.max(0, shown.unread - 1) : shown.unread,
        communications: shown.communications.filter((communication) => communication.id !== id),
      },
      () => deleteCommunication(id),
    );

  return (
    <div ref={root} className={styles.root}>
      <Suspense fallback={null}>
        <UnreadCount unread={unread} onCount={setCount} />
      </Suspense>
      <button
        type="button"
        className={styles.bell}
        aria-expanded={open}
        aria-controls={panel}
        aria-label={
          count > 0 ? `${say(text.open, locale)}, ${count} ${say(text.unread, locale)}` : say(text.open, locale)
        }
        onClick={() => setOpen(!open)}
      >
        <Icon name="bell" />
        {count > 0 && <span className={styles.badge}>{count > 99 ? "99+" : count}</span>}
      </button>
      {open && (
        <div id={panel} className={styles.panel}>
          <div className={styles.top}>
            <div className={styles.heading}>
              <p className={styles.title}>{say(text.open, locale)}</p>
              <p className={styles.text}>{say(text.text, locale)}</p>
            </div>
            {page && count > 0 && (
              <button type="button" className={styles.link} onClick={() => void read(page)}>
                {say(text.markAll, locale)}
              </button>
            )}
          </div>
          {!page ? (
            <Skeleton label={say(ACCOUNT_WORDS.common.loading, locale)} lines={3} />
          ) : page.communications.length === 0 ? (
            <p className={styles.empty}>{say(text.empty, locale)}</p>
          ) : (
            <ul className={styles.list}>
              {page.communications.map((communication) => (
                <li key={communication.id} className={classNames(styles.item, !communication.readAt && styles.unread)}>
                  <span className={styles.text}>
                    <span>{identifierWord(words, communication.identifier, communication.applicationIdentifier)}</span>
                    <time dateTime={communication.createdAt}>{formatAccountTime(communication.createdAt, locale)}</time>
                  </span>
                  {!communication.readAt && (
                    <button
                      type="button"
                      className={styles.action}
                      aria-label={say(text.markRead, locale)}
                      onClick={() => void read(page, [communication.id])}
                    >
                      <Icon name="check" />
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.action}
                    aria-label={say(ACCOUNT_WORDS.common.delete, locale)}
                    onClick={() => void drop(page, communication.id, !communication.readAt)}
                  >
                    <Icon name="trash" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link href={inboxHref} className={styles.all} onClick={() => setOpen(false)}>
            {say(text.all, locale)}
          </Link>
        </div>
      )}
    </div>
  );
}
