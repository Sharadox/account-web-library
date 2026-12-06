"use client";
import { useId, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { CodeBoxes } from "@sharadox/interface-web-library/code-boxes";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { formatClock, useCountdown } from "@sharadox/account-web-library/account-countdown";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import styles from "./index.module.scss";
import type { CodeDialogProperties } from "@sharadox/account-web-library/code-dialog/type";

/** The pop-up's inside, made again each time it opens (so the boxes start afresh). */
function CodeBody({
  locale,
  onClose,
  text,
  onSubmit,
  expiresAt,
  resendAt,
  onResend,
}: Omit<CodeDialogProperties, "open" | "title">) {
  const [pending, setPending] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [resent, setResent] = useState(false);
  const left = useCountdown(expiresAt);
  const wait = useCountdown(resendAt);
  const errorId = useId();
  const words = ACCOUNT_WORDS.code;
  const expired = left === 0;

  const submit = async (code: string) => {
    setPending(true);
    setError(null);
    const refusal = await onSubmit(code);
    setPending(false);
    if (refusal) {
      setError(refusal);
      setAttempt(attempt + 1);
    }
  };

  const resend = async () => {
    setError(null);
    setResent(false);
    setSending(true);
    const refusal = await onResend!();
    setSending(false);
    if (refusal) return setError(refusal);
    setResent(true);
    setAttempt(attempt + 1);
  };

  const resendButton = onResend && (
    <Button
      look={expired ? "primary" : "plain"}
      onClick={() => void resend()}
      pending={sending}
      disabled={Boolean(wait)}
    >
      {wait ? `${say(words.resendIn, locale)} ${formatClock(wait)}` : say(words.resend, locale)}
    </Button>
  );
  const errorLine = error && (
    <p id={errorId} className={styles.error} role="alert">
      {error}
    </p>
  );

  return (
    <>
      <div className={styles.text}>{text}</div>
      {expired ? (
        <div className={styles.expired}>
          <p>{say(words.expired, locale)}</p>
          {errorLine}
          <div className={styles.buttons}>
            {resendButton}
            <Button look="secondary" onClick={onClose}>
              {say(ACCOUNT_WORDS.common.cancel, locale)}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <CodeBoxes
            key={attempt}
            label={say(words.label, locale)}
            digitLabel={say(words.digit, locale)}
            ofLabel={say(words.of, locale)}
            onComplete={(code) => void submit(code)}
            invalid={Boolean(error)}
            disabled={pending}
            describedBy={error ? errorId : undefined}
            autoFocus
          />
          {left !== undefined && (
            <p className={styles.countdown}>
              {say(words.expiresIn, locale)} {formatClock(left)}
            </p>
          )}
          <p className={styles.status} aria-live="polite">
            {pending && say(words.checking, locale)}
            {resent && !pending && !error && say(words.resent, locale)}
          </p>
          {errorLine}
          {resendButton}
        </>
      )}
    </>
  );
}

/**
 * A pop-up in the middle of the screen asking for a one-time code: one square box per digit spread over its width,
 * sent the moment they're full, a loader while it's checked, the reason when it's refused (the boxes start again).
 * With `expiresAt`, a countdown to the code's expiry; once it runs out, only "Send a New Code" and "Cancel" are left.
 * With `onResend`, "Send a New Code", counting down to `resendAt` first.
 *
 * @example
 * <CodeDialog locale="en" open title="Check Your Email" text={…} expiresAt={expiresAt} resendAt={resendAt} onSubmit={check} onResend={send} onClose={close} />
 */
export function CodeDialog({ open, title, ...body }: CodeDialogProperties) {
  return (
    <Dialog open={open} onClose={body.onClose} title={title} closeLabel={say(ACCOUNT_WORDS.common.close, body.locale)}>
      <CodeBody {...body} />
    </Dialog>
  );
}
