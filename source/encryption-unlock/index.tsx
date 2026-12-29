"use client";
import { useEffect, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { ButtonGroup } from "@sharadox/interface-web-library/button-group";
import { Card } from "@sharadox/interface-web-library/card";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { useToast } from "@sharadox/interface-web-library/toast";
import { AccountKeyUnlockError, unlockAccountKey } from "@sharadox/account-web-library/account-key-unlock";
import type { AccountKeyUnlockMethod } from "@sharadox/account-web-library/account-key-unlock/type";
import { accountSiteAddress } from "@sharadox/account-web-library/account-site-address";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import type { EncryptionUnlockProperties } from "@sharadox/account-web-library/encryption-unlock/type";
import styles from "./index.module.scss";

const W = ACCOUNT_WORDS.unlock;
const E = ACCOUNT_WORDS.encryption;
const WORD_COUNT = 24;
const EMPTY: readonly string[] = Array.from({ length: WORD_COUNT }, () => "");

type Phase = "checking" | "locked" | "not-set-up" | "signed-out";

/** Why nothing opened, from an unlock's failure. */
const reasonOf = (error: unknown) => (error instanceof AccountKeyUnlockError ? error.reason : "refused");

/**
 * A product's "Your Data Is Locked" screen (`calendar.<domain>`, `credentials.<domain>`): it first tries this device
 * kept unlocked, at once and without asking; then offers Unlock With a Passkey and Use Your Recovery Phrase (a grid of
 * 24 boxes; pasting the whole phrase in the first fills them all), with a Keep This Device Unlocked box and the plain
 * warning that losing every passkey and the phrase loses the data. A passkey the passkey app couldn't use opens the
 * recovery phrase at once, saying why there with a link to Account Settings (to add another passkey); a closed
 * passkey ceremony says nothing. Without keys yet it leads to Set Up Encryption in
 * the account site's Encryption area on the same branch; signed out, it says to sign in. It asks the account site on
 * the same branch (`accountSiteAddress`) with the browser's cookies: the product keeps no secret, server or database
 * for the keys. The keys go to `onUnlock`, in memory only. A site on another domain that serves the key routes
 * itself (application.micaelpires.com, signed in with the Sharadox Account) passes `keyOrigin` (its own origin) and
 * `accountOrigin` (the account site on the paired branch, for the two links).
 *
 * @example
 * <EncryptionUnlock locale="en" applicationOrigin={location.origin} onUnlock={(identity) => setIdentity(identity)} />
 */
export function EncryptionUnlock({
  locale,
  applicationOrigin,
  keyOrigin,
  accountOrigin,
  onUnlock,
}: EncryptionUnlockProperties) {
  const { notify } = useToast();
  // The keys are the account site's (on the same branch) unless the site serves them itself, asked with the browser's cookies.
  const origin = keyOrigin ?? accountSiteAddress(applicationOrigin);
  // The account's own pages (Set Up Encryption, Account Settings) are on the account site that owns it.
  const accountPages = accountOrigin ?? origin;
  const [phase, setPhase] = useState<Phase>("checking");
  const [busy, setBusy] = useState<AccountKeyUnlockMethod | null>(null);
  const [keepUnlocked, setKeepUnlocked] = useState(false);
  const [phraseOpen, setPhraseOpen] = useState(false);
  const [words, setWords] = useState<readonly string[]>(EMPTY);
  // A passkey that failed: the recovery phrase opens at once, saying why in place.
  const [passkeyFailed, setPasskeyFailed] = useState(false);

  useEffect(() => {
    let current = true;
    unlockAccountKey({ method: "device", origin }).then(onUnlock, (error: unknown) => {
      if (!current) return;
      const reason = reasonOf(error);
      setPhase(reason === "not-set-up" ? "not-set-up" : reason === "access" ? "signed-out" : "locked");
    });
    return () => {
      current = false;
    };
    // Once per page and origin: a device kept unlocked opens by itself.
  }, [origin]);

  const open = async (method: "passkey" | "recovery-phrase") => {
    setBusy(method);
    try {
      onUnlock(
        await unlockAccountKey(
          method === "passkey"
            ? { method, keepUnlocked, origin }
            : { method, phrase: words.join(" "), keepUnlocked, origin },
        ),
      );
    } catch (error) {
      const reason = reasonOf(error);
      if (reason === "passkey") {
        setPasskeyFailed(true);
        setPhraseOpen(true);
      }
      // A closed ceremony was the person's own choice: nothing to say.
      if (reason === "canceled") return setBusy(null);
      const said = reason === "passkey" ? W.passkeyFailed : reason === "phrase" ? ACCOUNT_WORDS.error.phrase : null;
      notify(say(said ?? ACCOUNT_WORDS.error.generic, locale), "error");
    }
    setBusy(null);
  };

  const type = (index: number, value: string) => {
    const typed = value.trim().split(/\s+/);
    setWords((before) =>
      typed.length > 1
        ? before.map((word, at) => (at >= index && at - index < typed.length ? typed[at - index]! : word))
        : before.map((word, at) => (at === index ? value.trim() : word)),
    );
  };

  if (phase === "not-set-up")
    return (
      <Card
        title={say(W.notSetUpTitle, locale)}
        description={say(W.notSetUpText, locale)}
        action={
          <Button href={`${accountPages}/${locale}/encryption`} icon="key">
            {say(E.setUpEncryption, locale)}
          </Button>
        }
      />
    );
  if (phase === "signed-out") return <Card title={say(W.title, locale)} description={say(W.signedOut, locale)} />;
  const waiting = phase === "checking" || busy !== null;
  return (
    <Card title={say(W.title, locale)} description={say(W.text, locale)}>
      <div className={styles.screen}>
        <p className={styles.warning}>{say(W.lossWarning, locale)}</p>
        <Checkbox
          label={say(W.keepUnlocked, locale)}
          checked={keepUnlocked}
          disabled={waiting}
          onChange={(event) => setKeepUnlocked(event.target.checked)}
        />
        <p>{say(W.keepUnlockedText, locale)}</p>
        <ButtonGroup wrap>
          <Button
            icon="key"
            disabled={waiting && busy !== "passkey"}
            pending={phase === "checking" || busy === "passkey"}
            pendingLabel={say(phase === "checking" ? W.checking : ACCOUNT_WORDS.passkeys.waiting, locale)}
            onClick={() => void open("passkey")}
          >
            {say(E.unlockWithPasskey, locale)}
          </Button>
          <Button
            look="secondary"
            icon="document-check"
            disabled={waiting}
            onClick={() => setPhraseOpen((before) => !before)}
          >
            {say(E.useRecoveryPhrase, locale)}
          </Button>
        </ButtonGroup>
        {phraseOpen && (
          <fieldset className={styles.phrase} aria-label={say(W.phraseTitle, locale)}>
            <legend>{say(W.phraseTitle, locale)}</legend>
            {passkeyFailed && (
              <div className={styles.failed}>
                <p>{say(W.passkeyFailed, locale)}</p>
                <Button href={`${accountPages}/${locale}`} look="secondary" icon="settings" arrow={false}>
                  {say(W.accountSettings, locale)}
                </Button>
              </div>
            )}
            <p>{say(W.phraseText, locale)}</p>
            <div className={styles.words}>
              {words.map((word, index) => (
                <TextField
                  key={index}
                  label={`${say(E.word, locale)} ${index + 1}`}
                  value={word}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(event) => type(index, event.target.value)}
                />
              ))}
            </div>
            <ButtonGroup>
              <Button
                disabled={words.some((word) => word === "") || (busy !== null && busy !== "recovery-phrase")}
                pending={busy === "recovery-phrase"}
                onClick={() => void open("recovery-phrase")}
              >
                {say(E.unlock, locale)}
              </Button>
            </ButtonGroup>
          </fieldset>
        )}
      </div>
    </Card>
  );
}
