"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { CopyButton } from "@sharadox/interface-web-library/copy-button";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { ACCOUNT_WORDS, say, sayNamed } from "@sharadox/account-web-library/account-words";
import type { RecoveryPhraseDialogProperties } from "@sharadox/account-web-library/recovery-phrase-dialog/type";
import styles from "./index.module.scss";

const W = ACCOUNT_WORDS.encryption;

/** Three different word positions (1–24), picked at random, in order. */
function pickPositions(count: number): number[] {
  const chosen = new Set<number>();
  const random = new Uint32Array(1);
  while (chosen.size < 3) {
    crypto.getRandomValues(random);
    chosen.add((random[0]! % count) + 1);
  }
  return [...chosen].sort((first, second) => first - second);
}

/** Offers the words as a text file to keep. */
function download(phrase: string) {
  const address = URL.createObjectURL(new Blob([`${phrase}\n`], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = address;
  link.download = "recovery-phrase.txt";
  link.click();
  URL.revokeObjectURL(address);
}

/**
 * A new recovery phrase, in a dialog that can't be skipped: first the warning (the only ways to open the data, and
 * that `applicationName` can't recover it) with a box to check, before any word shows; then the 24 words, to copy or
 * download as a text file; then three of them, picked at random, typed back. Only then can it be saved (`onSave`).
 * Closing it starts again from the warning.
 *
 * @example
 * <RecoveryPhraseDialog locale="en" applicationName="Sharadox" open phrase={phrase} onSave={save} onClose={close} />
 */
export function RecoveryPhraseDialog({
  locale,
  applicationName,
  open,
  phrase,
  onSave,
  onClose,
}: RecoveryPhraseDialogProperties) {
  const words = useMemo(() => phrase.split(" "), [phrase]);
  const positions = useMemo(() => pickPositions(words.length), [words]);
  const [step, setStep] = useState<"warning" | "words" | "confirm">("warning");
  const [understood, setUnderstood] = useState(false);
  const [typed, setTyped] = useState<string[]>(["", "", ""]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) return;
    setStep("warning");
    setUnderstood(false);
    setTyped(["", "", ""]);
  }, [open]);

  const matches = positions.every((position, index) => typed[index]!.trim().toLowerCase() === words[position - 1]);
  const save = async () => {
    setSaving(true);
    const saved = await onSave();
    setSaving(false);
    if (saved) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={say(W.phraseTitle, locale)}
      closeLabel={say(ACCOUNT_WORDS.common.close, locale)}
    >
      {step === "warning" && (
        <div className={styles.step}>
          <p className={styles.warning}>{sayNamed(W.warning, locale, applicationName)}</p>
          <Checkbox
            label={sayNamed(W.understand, locale, applicationName)}
            checked={understood}
            onChange={(event) => setUnderstood(event.target.checked)}
          />
          <div className={styles.buttons}>
            <Button disabled={!understood} onClick={() => setStep("words")}>
              {say(W.showWords, locale)}
            </Button>
          </div>
        </div>
      )}
      {step === "words" && (
        <div className={styles.step}>
          <p>{say(W.wordsText, locale)}</p>
          <ol className={styles.words}>
            {words.map((word, index) => (
              <li key={index}>{word}</li>
            ))}
          </ol>
          <div className={styles.buttons}>
            <CopyButton
              value={phrase}
              label={say(ACCOUNT_WORDS.common.copy, locale)}
              copiedLabel={say(ACCOUNT_WORDS.common.copied, locale)}
            />
            <Button look="secondary" icon="download" onClick={() => download(phrase)}>
              {say(W.download, locale)}
            </Button>
            <Button onClick={() => setStep("confirm")}>{say(W.keptThem, locale)}</Button>
          </div>
        </div>
      )}
      {step === "confirm" && (
        <div className={styles.step}>
          <p>{say(W.confirmText, locale)}</p>
          {positions.map((position, index) => (
            <TextField
              key={position}
              label={`${say(W.word, locale)} ${position}`}
              value={typed[index]}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) =>
                setTyped((before) => before.map((value, at) => (at === index ? event.target.value : value)))
              }
            />
          ))}
          <div className={styles.buttons}>
            <Button
              disabled={!matches}
              pending={saving}
              pendingLabel={say(ACCOUNT_WORDS.common.saving, locale)}
              onClick={() => void save()}
            >
              {say(ACCOUNT_WORDS.common.save, locale)}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
