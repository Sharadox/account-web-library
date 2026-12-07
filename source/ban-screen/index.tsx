"use client";
import Link from "next/link";
import { Suspense, use, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { TextArea } from "@sharadox/interface-web-library/text-area";
import { formatClock, useCountdown } from "@sharadox/account-web-library/account-countdown";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import {
  PUNISHMENT_REVIEW_LIMIT,
  PUNISHMENT_REVIEW_STATEMENT_MAXIMUM_LENGTH,
} from "@sharadox/account-web-library/punishment-review";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type { BanScreenProperties, BanView } from "@sharadox/account-web-library/ban-screen/type";

const words = ACCOUNT_WORDS.ban;

type Shown = Omit<BanScreenProperties, "ban"> & { ban?: BanView };

/** The time left of the Ban, or "Permanent Ban". */
function BanEnd({ locale, endsAt }: { locale: BanScreenProperties["locale"]; endsAt: string | null }) {
  const left = useCountdown(endsAt ?? undefined);
  if (left === undefined) return <strong className={styles.end}>{say(words.permanent, locale)}</strong>;
  return (
    <>
      <span className={styles.label}>{say(words.endsIn, locale)}</span>
      <strong className={styles.end}>{formatClock(left)}</strong>
    </>
  );
}

/** Sign Out, a form posting to the site's server action, with a loader while it's sent. */
function SignOutButton({ label, disabled }: { label: string; disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" look="secondary" icon="sign-out" pending={pending} disabled={disabled}>
      {label}
    </Button>
  );
}

/** The screen, with the Ban or (still on its way) skeletons and disabled buttons. */
function BanScreenView({
  locale,
  ban,
  words: identifiers,
  requestPunishmentReview,
  deleteAccount,
  signOut,
  addAccountHref,
  children,
}: Shown) {
  const run = useScreenAction(locale);
  // Reviews asked for here, counted at once (and taken back if refused).
  const [asked, setAsked] = useState<Record<string, number>>({});
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [statement, setStatement] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const loading = say(ACCOUNT_WORDS.common.loading, locale);
  const punishments = ban?.punishments ?? [undefined];

  const sendReview = async () => {
    const issuedPunishmentId = reviewing!;
    const text = statement.trim();
    setReviewing(null);
    setStatement("");
    setAsked((before) => ({ ...before, [issuedPunishmentId]: (before[issuedPunishmentId] ?? 0) + 1 }));
    const done = await run(() => requestPunishmentReview({ issuedPunishmentId, statement: text }), words.asked);
    if (!done) setAsked((before) => ({ ...before, [issuedPunishmentId]: before[issuedPunishmentId]! - 1 }));
  };

  const confirmDelete = async () => {
    setDeletePending(true);
    await run(deleteAccount, ACCOUNT_WORDS.common.deleted);
    setDeletePending(false);
    setDeleting(false);
  };

  return (
    <section className={styles.screen}>
      <h1 className={styles.title}>{say(words.title, locale)}</h1>
      <p className={styles.countdown}>
        {ban ? <BanEnd locale={locale} endsAt={ban.endsAt} /> : <SkeletonValue width="12ch" label={loading} />}
      </p>
      <div className={styles.punishments}>
        {punishments.map((punishment, index) => {
          const left = punishment
            ? Math.max(
                0,
                PUNISHMENT_REVIEW_LIMIT - punishment.reviewCount - (asked[punishment.issuedPunishmentId] ?? 0),
              )
            : undefined;
          return (
            <article key={punishment?.issuedPunishmentId ?? index} className={styles.punishment}>
              <Card
                action={
                  <Button
                    look="secondary"
                    disabled={!left}
                    onClick={() => setReviewing(punishment!.issuedPunishmentId)}
                  >
                    {say(words.askReview, locale)}
                  </Button>
                }
              >
                <span className={styles.label}>{say(words.ruleBroken, locale)}</span>
                <strong className={styles.rule}>
                  {punishment ? (
                    identifierWord(identifiers, punishment.ruleIdentifier, punishment.applicationIdentifier)
                  ) : (
                    <SkeletonValue width="14ch" />
                  )}
                </strong>
                <span className={styles.label}>
                  {say(words.reviewsLeft, locale)}{" "}
                  <strong>{left === undefined ? <SkeletonValue width="1ch" /> : left}</strong>
                </span>
              </Card>
            </article>
          );
        })}
      </div>
      <div className={styles.actions}>
        <Button look="danger" icon="trash" disabled={!ban} onClick={() => setDeleting(true)}>
          {say(ACCOUNT_WORDS.data.deleteAccount, locale)}
        </Button>
        <form action={signOut}>
          <SignOutButton label={say(ACCOUNT_WORDS.account.signOut, locale)} disabled={!ban} />
        </form>
        <Button look="secondary" icon="plus" href={addAccountHref} arrow={false} link={Link}>
          {say(ACCOUNT_WORDS.account.addAccount, locale)}
        </Button>
      </div>
      {children && <div className={styles.more}>{children}</div>}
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
      <Dialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={say(ACCOUNT_WORDS.data.deleteAccount, locale)}
        closeLabel={say(ACCOUNT_WORDS.common.close, locale)}
      >
        <p className={styles.text}>{say(ACCOUNT_WORDS.data.deleteText, locale)}</p>
        <div className={styles.buttons}>
          <Button
            look="danger"
            pending={deletePending}
            pendingLabel={say(ACCOUNT_WORDS.common.deleting, locale)}
            onClick={() => void confirmDelete()}
          >
            {say(ACCOUNT_WORDS.data.deleteAccount, locale)}
          </Button>
          <Button look="secondary" disabled={deletePending} onClick={() => setDeleting(false)}>
            {say(ACCOUNT_WORDS.common.cancel, locale)}
          </Button>
        </div>
      </Dialog>
    </section>
  );
}

/** The screen once the Ban is there. */
function LoadedBan({ ban, ...properties }: BanScreenProperties) {
  return <BanScreenView {...properties} ban={use(ban)} />;
}

/**
 * The only screen a banned Account sees: a countdown to the end of the Ban (or "Permanent Ban"), each Punishment's
 * Rule with "Ask for a Punishment Review" (a statement in a dialog; at most two per Punishment, how many are left shown and
 * counted at once), Delete Account (asked first), Sign Out and Add Account, then `children`: what else it can still do (downloading its
 * data, its Communication settings). The screen shows at once; the Ban streams in.
 *
 * @example
 * <BanScreen locale="en" ban={readBan()} words={words} requestPunishmentReview={review} deleteAccount={remove} signOut={signOut} addAccountHref="/en/account/authentication" />
 */
export function BanScreen(properties: BanScreenProperties) {
  return (
    <Suspense fallback={<BanScreenView {...properties} ban={undefined} />}>
      <LoadedBan {...properties} />
    </Suspense>
  );
}
