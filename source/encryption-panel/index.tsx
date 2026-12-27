"use client";
import { createAccount } from "@sharadox/end-to-end-encryption-web-library/account-key";
import {
  unwrapAccountKeyWithPasskey,
  wrapAccountKeyWithPasskey,
} from "@sharadox/end-to-end-encryption-web-library/passkey-key";
import {
  createRecoveryPhrase,
  unwrapAccountKeyWithRecoveryPhrase,
  wrapAccountKeyWithRecoveryPhrase,
} from "@sharadox/end-to-end-encryption-web-library/recovery-phrase";
import { Suspense, use, useState, type ReactNode } from "react";
import { Icon } from "@sharadox/icon-web-library/icon";
import { Button } from "@sharadox/interface-web-library/button";
import { ButtonGroup } from "@sharadox/interface-web-library/button-group";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { TextArea } from "@sharadox/interface-web-library/text-area";
import { useToast } from "@sharadox/interface-web-library/toast";
import { AccountSection } from "@sharadox/account-web-library/account-section";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import type {
  EncryptionAccount,
  EncryptionFunctions,
  EncryptionPanelProperties,
  EncryptionScreenPasskey,
  EncryptionScreenState,
} from "@sharadox/account-web-library/encryption-panel/type";
import { authenticateWithPasskey } from "@sharadox/account-web-library/passkey-browser";
import { RecoveryPhraseDialog } from "@sharadox/account-web-library/recovery-phrase-dialog";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";

const W = ACCOUNT_WORDS.encryption;

/** The browser's end-to-end encryption, from end-to-end-encryption-web-library itself. */
const END_TO_END_ENCRYPTION: EncryptionFunctions = {
  createAccount,
  createRecoveryPhrase,
  wrapAccountKeyWithRecoveryPhrase,
  unwrapAccountKeyWithRecoveryPhrase,
  wrapAccountKeyWithPasskey,
  unwrapAccountKeyWithPasskey,
};
const S = ACCOUNT_WORDS.section;
const T = ACCOUNT_WORDS.sectionText;

type Locale = EncryptionPanelProperties["locale"];

/** The keys' card: their state, and the actions the state allows. */
function KeysCard({
  locale,
  state,
  unlocked,
  actions,
}: {
  locale: Locale;
  state?: EncryptionScreenState;
  unlocked: boolean;
  actions?: ReactNode;
}) {
  const value = (shown: ReactNode) =>
    state ? shown : <SkeletonValue width="10ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />;
  const description = !state?.setUp ? W.notSetUpText : unlocked ? W.unlockedText : W.lockedText;
  return (
    <Card title={say(W.title, locale)} description={say(description, locale)} action={actions}>
      <dl className={styles.facts}>
        <dt>{say(W.title, locale)}</dt>
        <dd>{value(say(state?.setUp ? W.setUp : W.notSetUp, locale))}</dd>
        {state?.setUp && (
          <>
            <dt>{say(W.generation, locale)}</dt>
            <dd>{state.generation}</dd>
            <dt>{say(W.recoveryPhrase, locale)}</dt>
            <dd>
              {say(W.madeOn, locale)} {formatAccountTime(state.recoveryPhraseMadeAt!, locale)}
            </dd>
            <dt>{say(W.thisDevice, locale)}</dt>
            <dd>{say(unlocked ? W.unlocked : W.locked, locale)}</dd>
          </>
        )}
      </dl>
    </Card>
  );
}

/** One passkey's card: when it was added, and whether it opens the data (or could, with Let It Open Your Data). */
function PasskeyCard({
  locale,
  passkey,
  action,
}: {
  locale: Locale;
  passkey?: EncryptionScreenPasskey;
  action?: ReactNode;
}) {
  const status = !passkey ? null : passkey.opensData ? W.opens : passkey.prf ? W.notYetOpens : W.cannotOpen;
  return (
    <Card
      title={say(ACCOUNT_WORDS.account.passkey, locale)}
      description={
        passkey ? (
          `${say(W.passkeyText, locale)} ${formatAccountTime(passkey.createdAt, locale)}`
        ) : (
          <SkeletonValue width="14ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
        )
      }
      action={action}
    >
      {status && (
        <span className={styles.passkey}>
          <Icon name={passkey!.opensData ? "lock" : "warning"} />
          {say(status, locale)}
        </span>
      )}
    </Card>
  );
}

/** The state as read, with the instant changes made since. */
function useShown(state: Promise<EncryptionScreenState>, changes: Changes): EncryptionScreenState {
  const read = use(state);
  return {
    ...read,
    ...changes.keys,
    passkeys: read.passkeys.map((passkey) =>
      changes.opening.includes(passkey.passkeyId) ? { ...passkey, opensData: true } : passkey,
    ),
  };
}

/** Draws its children with the state once it is there (inside its section's `Suspense`). */
function Loaded({
  state,
  changes,
  children,
}: {
  state: Promise<EncryptionScreenState>;
  changes: Changes;
  children: (shown: EncryptionScreenState) => ReactNode;
}) {
  return children(useShown(state, changes));
}

/** What changed on this page before the server's state shows it. */
interface Changes {
  keys?: Partial<Pick<EncryptionScreenState, "setUp" | "generation" | "recoveryPhraseMadeAt">>;
  /** Passkeys that now open the data. */
  opening: string[];
}

/**
 * The Encryption area of Account Settings: two sections. **Your Keys**: whether end-to-end encryption is set up, its
 * generation, when the recovery phrase was made, whether this device is unlocked, and the actions the state allows (Set
 * Up Encryption, Unlock With a Passkey, Use Your Recovery Phrase, Make a New Recovery Phrase, Lock This Device). **Passkeys
 * That Open Your Data**: each passkey and whether it opens the data, with Let It Open Your Data for one whose device
 * could. Every key is made, wrapped and opened in the browser by end-to-end-encryption-web-library (`encryption`
 * replaces its functions, for tests): the server gets wraps and public keys only. The
 * recovery phrase goes through `RecoveryPhraseDialog` (its warning, the box to check, three words typed back) before
 * anything is saved. The opened account key stays in this page's memory (`onUnlock`, `onLock`). Changes show at once and
 * go back if refused, each with a notification.
 *
 * @example
 * <EncryptionPanel locale="en" applicationName="Sharadox" state={readState()} encryption={encryption} {...actions} />
 */
export function EncryptionPanel(properties: EncryptionPanelProperties) {
  const {
    locale,
    applicationName,
    state,
    encryption = END_TO_END_ENCRYPTION,
    readAccountKey,
    createAccountKey,
    setAccountKeyRecovery,
    addAccountKeyPasskeyWrap,
    startPasskeyUnlock,
    verifyPasskeyUnlock,
    onUnlock,
    onLock,
  } = properties;
  const { notify } = useToast();
  const run = useScreenAction(locale);
  const [account, setAccount] = useState<EncryptionAccount | null>(null);
  const [changes, setChanges] = useState<Changes>({ opening: [] });
  const [busy, setBusy] = useState<string | null>(null);
  const [phrase, setPhrase] = useState<{ words: string; purpose: "set-up" | "new"; accountId: string } | null>(null);
  const [typing, setTyping] = useState<{ accountId: string } | null>(null);
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState<string | null>(null);

  const refuse = (reason: string, retryAfterSeconds?: number) => {
    notify(explainRefusal({ reason, retryAfterSeconds }, locale), "error");
    return null;
  };
  const opened = (next: EncryptionAccount) => {
    setAccount(next);
    notify(say(W.unlockedDone, locale), "success");
    onUnlock?.(next);
  };

  /** A passkey ceremony for this account (or one passkey): the passkey that answered and its PRF output. */
  const ceremony = async (passkeyId?: string) => {
    const started = await startPasskeyUnlock(passkeyId ? { passkeyId } : {});
    if (!("options" in started)) return refuse(started.reason, started.retryAfterSeconds);
    let result: Awaited<ReturnType<typeof authenticateWithPasskey>>;
    try {
      result = await authenticateWithPasskey(started.options);
    } catch {
      return refuse("passkey-canceled");
    }
    if (!result.prfOutput) return refuse("passkey-cannot-open");
    const verified = await verifyPasskeyUnlock(result.response);
    if (!("passkeyId" in verified)) return refuse(verified.reason, verified.retryAfterSeconds);
    return { passkeyId: verified.passkeyId, prfOutput: result.prfOutput };
  };

  const working = async (name: string, work: () => Promise<unknown>) => {
    setBusy(name);
    try {
      await work();
    } catch {
      refuse("failed");
    }
    setBusy(null);
  };

  const unlockWithPasskey = (accountId: string) =>
    working("unlock", async () => {
      const proof = await ceremony();
      if (!proof) return;
      const key = await readAccountKey();
      if (!("passkeyWraps" in key)) return refuse(key.reason, key.retryAfterSeconds);
      const wrap = key.passkeyWraps.find(({ passkeyId }) => passkeyId === proof.passkeyId);
      if (!wrap) return refuse("passkey-cannot-open");
      let accountKey: Uint8Array;
      try {
        accountKey = await encryption.unwrapAccountKeyWithPasskey({ ...wrap, prfOutput: proof.prfOutput, accountId });
      } catch {
        return refuse("passkey-cannot-open");
      }
      opened({ accountId, generation: key.generation, accountKey });
    });

  const unlockWithPhrase = async () => {
    const { accountId } = typing!;
    setBusy("phrase");
    setTypedError(null);
    const key = await readAccountKey();
    if (!("passkeyWraps" in key)) {
      setBusy(null);
      return setTypedError(explainRefusal(key, locale));
    }
    try {
      const accountKey = await encryption.unwrapAccountKeyWithRecoveryPhrase({
        wrappedKey: key.recoveryWrappedKey!,
        phrase: typed,
        accountId,
      });
      setTyping(null);
      setTyped("");
      opened({ accountId, generation: key.generation, accountKey });
    } catch {
      setTypedError(explainRefusal({ reason: "phrase" }, locale));
    }
    setBusy(null);
  };

  const lock = () => {
    setAccount(null);
    notify(say(W.lockedDone, locale), "success");
    onLock?.();
  };

  /** Saves what the dialog's phrase wraps: the first keys, or the account key again. */
  const savePhrase = async (): Promise<boolean> => {
    const { words, purpose, accountId } = phrase!;
    const before = changes.keys;
    try {
      if (purpose === "set-up") {
        const made = await encryption.createAccount({ accountId });
        const recoveryWrappedKey = await encryption.wrapAccountKeyWithRecoveryPhrase({
          accountKey: made.account.accountKey,
          phrase: words,
          accountId,
        });
        const { generation, ...record } = made.record;
        setChanges((now) => ({
          ...now,
          keys: { setUp: true, generation, recoveryPhraseMadeAt: new Date().toISOString() },
        }));
        if (!(await run(() => createAccountKey({ ...record, recoveryWrappedKey }), W.setUpDone))) {
          setChanges((now) => ({ ...now, keys: before }));
          return false;
        }
        setAccount(made.account);
        onUnlock?.(made.account);
        return true;
      }
      const wrappedKey = await encryption.wrapAccountKeyWithRecoveryPhrase({
        accountKey: account!.accountKey,
        phrase: words,
        accountId,
      });
      setChanges((now) => ({ ...now, keys: { ...now.keys, recoveryPhraseMadeAt: new Date().toISOString() } }));
      if (!(await run(() => setAccountKeyRecovery(wrappedKey), W.phraseSaved))) {
        setChanges((now) => ({ ...now, keys: before }));
        return false;
      }
      return true;
    } catch {
      refuse("failed");
      return false;
    }
  };

  const letOpen = (accountId: string, passkeyId: string) =>
    working(passkeyId, async () => {
      const proof = await ceremony(passkeyId);
      if (!proof) return;
      if (proof.passkeyId !== passkeyId) return refuse("passkey-cannot-open");
      const wrap = await encryption.wrapAccountKeyWithPasskey({
        accountKey: account!.accountKey,
        prfOutput: proof.prfOutput,
        accountId,
        passkeyId,
      });
      setChanges((now) => ({ ...now, opening: [...now.opening, passkeyId] }));
      if (!(await run(() => addAccountKeyPasskeyWrap({ passkeyId, ...wrap }), W.passkeyAdded)))
        setChanges((now) => ({ ...now, opening: now.opening.filter((opening) => opening !== passkeyId) }));
    });

  const startPhrase = (purpose: "set-up" | "new", accountId: string) =>
    setPhrase({ words: encryption.createRecoveryPhrase(), purpose, accountId });

  const keys = (shown: EncryptionScreenState) => {
    const unlocked = account !== null;
    let actions: ReactNode = null;
    if (!shown.setUp)
      actions = (
        <Button icon="lock" onClick={() => startPhrase("set-up", shown.accountId)}>
          {say(W.setUpEncryption, locale)}
        </Button>
      );
    else if (unlocked)
      actions = (
        <ButtonGroup wrap>
          <Button look="secondary" icon="refresh" onClick={() => startPhrase("new", shown.accountId)}>
            {say(W.newRecoveryPhrase, locale)}
          </Button>
          <Button look="secondary" icon="lock" onClick={lock}>
            {say(W.lock, locale)}
          </Button>
        </ButtonGroup>
      );
    else
      actions = (
        <ButtonGroup wrap>
          <Button
            icon="key"
            pending={busy === "unlock"}
            pendingLabel={say(ACCOUNT_WORDS.passkeys.waiting, locale)}
            onClick={() => void unlockWithPasskey(shown.accountId)}
          >
            {say(W.unlockWithPasskey, locale)}
          </Button>
          <Button look="secondary" onClick={() => setTyping({ accountId: shown.accountId })}>
            {say(W.useRecoveryPhrase, locale)}
          </Button>
        </ButtonGroup>
      );
    return <KeysCard locale={locale} state={shown} unlocked={unlocked} actions={actions} />;
  };

  const passkeys = (shown: EncryptionScreenState) => {
    if (shown.passkeys.length === 0)
      return (
        <Card>
          <p className={styles.empty}>{say(W.noPasskeys, locale)}</p>
        </Card>
      );
    return (
      <>
        {!shown.setUp && <p className={styles.empty}>{say(W.passkeysNotSetUp, locale)}</p>}
        <ul className={styles.list}>
          {shown.passkeys.map((passkey) => (
            <li key={passkey.passkeyId}>
              <PasskeyCard
                locale={locale}
                passkey={passkey}
                action={
                  account &&
                  passkey.prf &&
                  !passkey.opensData && (
                    <Button
                      look="secondary"
                      icon="key"
                      pending={busy === passkey.passkeyId}
                      pendingLabel={say(ACCOUNT_WORDS.passkeys.waiting, locale)}
                      onClick={() => void letOpen(shown.accountId, passkey.passkeyId)}
                    >
                      {say(W.letPasskeyOpen, locale)}
                    </Button>
                  )
                }
              />
            </li>
          ))}
        </ul>
      </>
    );
  };

  return (
    <>
      <AccountSection
        id="encryption-keys"
        title={say(S.encryptionKeys, locale)}
        description={say(T.encryptionKeys, locale)}
      >
        <Suspense fallback={<KeysCard locale={locale} unlocked={false} />}>
          <Loaded state={state} changes={changes}>
            {keys}
          </Loaded>
        </Suspense>
      </AccountSection>
      <AccountSection
        id="encryption-passkeys"
        title={say(S.encryptionPasskeys, locale)}
        description={say(T.encryptionPasskeys, locale)}
      >
        <Suspense
          fallback={
            <ul className={styles.list}>
              <li>
                <PasskeyCard locale={locale} />
              </li>
            </ul>
          }
        >
          <Loaded state={state} changes={changes}>
            {passkeys}
          </Loaded>
        </Suspense>
      </AccountSection>
      {phrase && (
        <RecoveryPhraseDialog
          locale={locale}
          applicationName={applicationName}
          open
          phrase={phrase.words}
          onSave={savePhrase}
          onClose={() => setPhrase(null)}
        />
      )}
      <Dialog
        open={typing !== null}
        onClose={() => {
          setTyping(null);
          setTypedError(null);
        }}
        title={say(W.useRecoveryPhrase, locale)}
        closeLabel={say(ACCOUNT_WORDS.common.close, locale)}
      >
        <div className={styles.unlock}>
          <p>{say(W.phraseText, locale)}</p>
          <TextArea
            label={say(W.recoveryPhrase, locale)}
            value={typed}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
            error={typedError}
          />
          <div className={styles.buttons}>
            <Button
              pending={busy === "phrase"}
              pendingLabel={say(ACCOUNT_WORDS.common.working, locale)}
              onClick={() => void unlockWithPhrase()}
            >
              {say(W.unlock, locale)}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
