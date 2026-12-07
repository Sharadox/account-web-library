"use client";
import { Suspense, use, useState, type ReactNode } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { punishmentWord } from "@sharadox/account-web-library/punishment-description";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type {
  PunishmentReviewListProperties,
  PunishmentReviewView,
} from "@sharadox/account-web-library/punishment-review-list/type";
import { usePagedList } from "@sharadox/account-web-library/paged-list";

/** What a review card shows, value by value. */
interface ReviewCardProperties {
  locale: AccountLocale;
  rule: ReactNode;
  application: ReactNode;
  identifier: ReactNode;
  createdAt: ReactNode;
  statement: ReactNode;
  /** Uphold and Lift, the decision, or a loader. */
  action: ReactNode;
}

/** One review's card: its values in a list of terms, its buttons centered beside them. */
function ReviewCard({ locale, rule, application, identifier, createdAt, statement, action }: ReviewCardProperties) {
  const account = ACCOUNT_WORDS.account;
  const rows: [string, ReactNode][] = [
    [say(account.rule, locale), rule],
    [say(account.application, locale), application],
    [say(account.identifier, locale), identifier],
    [say(ACCOUNT_WORDS.common.createdOn, locale), createdAt],
    [say(ACCOUNT_WORDS.applications.statement, locale), statement],
  ];
  return (
    <Card action={action}>
      <dl className={styles.values}>
        {rows.map(([term, value]) => (
          <div key={term} className={styles.value}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** Uphold and Lift, side by side. */
function DecideButtons({
  locale,
  disabled,
  onDecide,
}: {
  locale: AccountLocale;
  disabled: boolean;
  onDecide?: (outcome: "upheld" | "lifted") => void;
}) {
  const text = ACCOUNT_WORDS.applications;
  return (
    <div className={styles.buttons}>
      <WayButton
        way={{ action: "punishment-review-decision", way: "create" }}
        look="secondary"
        icon="check"
        disabled={disabled}
        onClick={() => onDecide!("upheld")}
      >
        {say(text.uphold, locale)}
      </WayButton>
      <WayButton
        way={{ action: "punishment-review-decision", way: "create" }}
        look="danger"
        disabled={disabled}
        onClick={() => onDecide!("lifted")}
      >
        {say(text.lift, locale)}
      </WayButton>
    </div>
  );
}

/** A review's card of skeletons, its buttons waiting. */
const skeletonCard = (locale: PunishmentReviewListProperties["locale"]) => (
  <ReviewCard
    locale={locale}
    rule={<SkeletonValue width="14ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />}
    application={<SkeletonValue width="12ch" />}
    identifier={<SkeletonValue width="10ch" />}
    createdAt={<SkeletonValue width="16ch" />}
    statement={<SkeletonValue width="30ch" />}
    action={<DecideButtons locale={locale} disabled />}
  />
);

/** The reviews once they are there, a page at a time. */
function LoadedReviews({
  locale,
  punishmentReviews,
  words,
  decidePunishmentReview,
  readPunishmentReviewPage,
}: PunishmentReviewListProperties) {
  const pages = usePagedList(use(punishmentReviews), readPunishmentReviewPage, ({ id }) => id);
  const list = useOptimisticList<PunishmentReviewView>(pages.items!, (review) => review.id);
  const [upholding, setUpholding] = useState<ReadonlyMap<string, boolean>>(new Map());
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;

  const uphold = async (id: string) => {
    setUpholding((map) => new Map(map).set(id, true));
    const done = await run(
      () => decidePunishmentReview({ punishmentReviewId: id, outcome: "upheld" }),
      text.upheldNotice,
    );
    setUpholding((map) => {
      const next = new Map(map);
      if (done) next.set(id, false);
      else next.delete(id);
      return next;
    });
  };
  const lift = (id: string) =>
    void list.remove(id, () =>
      run(() => decidePunishmentReview({ punishmentReviewId: id, outcome: "lifted" }), text.liftedNotice),
    );

  if (list.items.length === 0) return <p className={styles.empty}>{say(text.noPunishmentReviews, locale)}</p>;
  return (
    <ul className={styles.list}>
      {list.items.map(({ item, pending }) => {
        const state = upholding.get(item.id);
        const upheld = item.decision !== null || state !== undefined;
        return (
          <li key={item.id}>
            <ReviewCard
              locale={locale}
              rule={`${punishmentWord(words, item.punishmentIdentifier, locale, item.applicationIdentifier)} · ${identifierWord(words, item.ruleIdentifier, item.applicationIdentifier)}`}
              application={identifierWord(words, item.applicationIdentifier)}
              identifier={item.identifier === null ? "—" : `@${item.identifier}`}
              createdAt={formatAccountTime(item.createdAt, locale)}
              statement={<span className={styles.statement}>{item.statement}</span>}
              action={
                <div className={styles.decision}>
                  {upheld ? (
                    <span className={styles.upheld}>{say(text.upheld, locale)}</span>
                  ) : (
                    <DecideButtons
                      locale={locale}
                      disabled={pending}
                      onDecide={(outcome) => (outcome === "upheld" ? void uphold(item.id) : lift(item.id))}
                    />
                  )}
                  {(pending || state) && <PendingMark label={say(ACCOUNT_WORDS.common.saving, locale)} />}
                </div>
              }
            />
          </li>
        );
      })}
      {pages.loading && <li>{skeletonCard(locale)}</li>}
      {pages.sentinel}
    </ul>
  );
}

/**
 * The Punishment Reviews asked for on the account's Applications' Punishments, for their owner to decide: one card each
 * with the Rule broken, the Application, the Identifier the Punishment holds, when it was asked and why; Uphold or Lift
 * (lifting deletes the Punishment, so the review goes). A decision shows at once with a loader, goes back if refused, and
 * is notified. The list shows at once; while the reviews are on their way, a card with skeletons and its buttons
 * waiting.
 *
 * @example
 * <PunishmentReviewList locale="en" punishmentReviews={readPunishmentReviews()} words={words} decidePunishmentReview={decide} />
 */
export function PunishmentReviewList(properties: PunishmentReviewListProperties) {
  const { locale } = properties;
  return (
    <div className={styles.reviews}>
      <p className={styles.text}>{say(ACCOUNT_WORDS.applications.punishmentReviewsText, locale)}</p>
      <Suspense
        fallback={
          <ul className={styles.list} aria-busy="true">
            <li>{skeletonCard(locale)}</li>
          </ul>
        }
      >
        <LoadedReviews {...properties} />
      </Suspense>
    </div>
  );
}
