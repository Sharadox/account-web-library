"use client";
import { Suspense, use, useState } from "react";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { TextArea } from "@sharadox/interface-web-library/text-area";
import { Button } from "@sharadox/interface-web-library/button";
import { formatClock, useCountdown } from "@sharadox/account-web-library/account-countdown";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { punishmentWord } from "@sharadox/account-web-library/punishment-description";
import {
  PUNISHMENT_REVIEW_LIMIT,
  PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH,
} from "@sharadox/account-web-library/punishment-review-limit";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import { WayButton } from "@sharadox/account-web-library/way-button";
import styles from "./index.module.scss";
import type {
  AccountPunishmentListProperties,
  AccountPunishmentView,
} from "@sharadox/account-web-library/account-punishment-list/type";

const words = ACCOUNT_WORDS.punishments;

type Shown = Omit<AccountPunishmentListProperties, "punishments"> & { punishments?: AccountPunishmentView[] };

/** The time left of a Punishment, or "Permanent". */
function PunishmentEnd({
  locale,
  endsAt,
}: {
  locale: AccountPunishmentListProperties["locale"];
  endsAt: string | null;
}) {
  const left = useCountdown(endsAt ?? undefined);
  if (left === undefined) return <strong className={styles.value}>{say(words.permanent, locale)}</strong>;
  return <strong className={styles.value}>{formatClock(left)}</strong>;
}

/** The list, with the Punishments or (still on their way) one card of skeletons and its button disabled. */
function PunishmentListView({ locale, punishments, words: identifiers, requestPunishmentReview }: Shown) {
  const run = useScreenAction(locale);
  // Reviews asked for here, counted at once (and taken back if refused).
  const [asked, setAsked] = useState<Record<string, number>>({});
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [statement, setStatement] = useState("");

  const sendReview = async () => {
    const issuedPunishmentId = reviewing!;
    const text = statement.trim();
    setReviewing(null);
    setStatement("");
    setAsked((before) => ({ ...before, [issuedPunishmentId]: (before[issuedPunishmentId] ?? 0) + 1 }));
    const done = await run(() => requestPunishmentReview({ issuedPunishmentId, statement: text }), words.asked);
    if (!done) setAsked((before) => ({ ...before, [issuedPunishmentId]: before[issuedPunishmentId]! - 1 }));
  };

  if (punishments?.length === 0)
    return (
      <Card>
        <p className={styles.empty}>{say(words.empty, locale)}</p>
      </Card>
    );
  return (
    <div className={styles.list}>
      {(punishments ?? [undefined]).map((punishment, index) => {
        const left = punishment
          ? Math.max(0, PUNISHMENT_REVIEW_LIMIT - punishment.reviewCount - (asked[punishment.issuedPunishmentId] ?? 0))
          : undefined;
        return (
          <article key={punishment?.issuedPunishmentId ?? index} className={styles.punishment}>
            <Card
              action={
                <WayButton
                  way={{ action: "punishment-review", way: "create" }}
                  look="secondary"
                  disabled={!left}
                  onClick={() => setReviewing(punishment!.issuedPunishmentId)}
                >
                  {say(words.askReview, locale)}
                </WayButton>
              }
            >
              <span className={styles.label}>{say(words.ruleBroken, locale)}</span>
              <strong className={styles.value}>
                {punishment ? (
                  identifierWord(identifiers, punishment.ruleIdentifier, punishment.applicationIdentifier)
                ) : (
                  <SkeletonValue width="14ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
                )}
              </strong>
              <span className={styles.label}>{say(words.punishment, locale)}</span>
              <strong className={styles.value}>
                {punishment ? (
                  punishmentWord(identifiers, punishment.punishmentIdentifier, locale, punishment.applicationIdentifier)
                ) : (
                  <SkeletonValue width="8ch" />
                )}
              </strong>
              <span className={styles.label}>{say(words.endsIn, locale)}</span>
              {punishment ? (
                <PunishmentEnd locale={locale} endsAt={punishment.endsAt} />
              ) : (
                <SkeletonValue width="10ch" />
              )}
              <span className={styles.label}>
                {say(words.reviewsLeft, locale)}{" "}
                <strong>{left === undefined ? <SkeletonValue width="1ch" /> : left}</strong>
              </span>
            </Card>
          </article>
        );
      })}
      <Dialog
        open={reviewing !== null}
        onClose={() => setReviewing(null)}
        title={say(words.askReview, locale)}
        closeLabel={say(ACCOUNT_WORDS.common.close, locale)}
      >
        <TextArea
          className={styles.field}
          label={say(words.statement, locale)}
          hint={say(ACCOUNT_WORDS.error.statement, locale)}
          value={statement}
          maxLength={PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH}
          rows={5}
          onChange={(event) => setStatement(event.target.value)}
        />
        <div className={styles.buttons}>
          <Button disabled={statement.trim() === ""} onClick={() => void sendReview()}>
            {say(words.send, locale)}
          </Button>
          <Button look="secondary" onClick={() => setReviewing(null)}>
            {say(ACCOUNT_WORDS.common.cancel, locale)}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

/** The list once the Punishments are there. */
function LoadedPunishments({ punishments, ...properties }: AccountPunishmentListProperties) {
  return <PunishmentListView {...properties} punishments={use(punishments)} />;
}

/**
 * The account's Punishments in force, one card each: the Rule broken, the Punishment, a countdown to its end (or
 * "Permanent"), and "Ask for a Punishment Review" (a statement in a dialog; at most two per Punishment, how many are
 * left shown and counted at once; disabled up front when a Role prohibits asking, as `WayRefusalProvider` says). The
 * list shows at once; the Punishments stream in.
 *
 * @example
 * <AccountPunishmentList locale="en" punishments={punishmentData()} words={words} requestPunishmentReview={review} />
 */
export function AccountPunishmentList(properties: AccountPunishmentListProperties) {
  return (
    <Suspense fallback={<PunishmentListView {...properties} punishments={undefined} />}>
      <LoadedPunishments {...properties} />
    </Suspense>
  );
}
