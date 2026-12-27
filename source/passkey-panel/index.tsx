"use client";
import { Suspense, use, useState } from "react";
import { Icon } from "@sharadox/icon-web-library/icon";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { useToast } from "@sharadox/interface-web-library/toast";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { usePagedList } from "@sharadox/account-web-library/paged-list";
import type { Page } from "@sharadox/account-web-library/page/type";
import { registerPasskey } from "@sharadox/account-web-library/passkey-browser";
import type { ListedPasskey, PasskeyPanelProperties } from "@sharadox/account-web-library/passkey-panel/type";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { WaySwitch } from "@sharadox/account-web-library/way-switch";
import styles from "./index.module.scss";

type Locale = PasskeyPanelProperties["locale"];
const words = ACCOUNT_WORDS.passkeys;

/** One passkey's card: when it was added, whether it can open encrypted data, its Required switch and Delete. */
function PasskeyCard({
  locale,
  passkey,
  pending,
  onRequired,
  onDelete,
}: {
  locale: Locale;
  passkey?: ListedPasskey;
  pending?: boolean;
  onRequired?: (required: boolean) => Promise<boolean>;
  onDelete?: () => void;
}) {
  const ready = passkey !== undefined && !pending;
  return (
    <Card
      action={
        <div className={styles.buttons}>
          <WaySwitch
            way={{ action: "authentication-method-requirement", way: "write" }}
            label={say(ACCOUNT_WORDS.methods.required, locale)}
            checked={passkey?.required ?? false}
            disabled={!ready}
            onChange={(required) => onRequired!(required)}
          />
          <WayButton
            way={{ action: "passkey", way: "delete" }}
            look="secondary"
            icon="trash"
            disabled={!ready}
            onClick={onDelete}
          >
            {say(ACCOUNT_WORDS.common.delete, locale)}
          </WayButton>
        </div>
      }
    >
      <div className={styles.passkey}>
        <strong>{say(ACCOUNT_WORDS.account.passkey, locale)}</strong>
        {pending ? (
          <PendingMark label={say(ACCOUNT_WORDS.common.saving, locale)} />
        ) : passkey ? (
          <>
            <span>
              {say(ACCOUNT_WORDS.common.addedOn, locale)} {formatAccountTime(passkey.createdAt, locale)}
            </span>
            <span className={styles.opens}>
              <Icon name={passkey.prf ? "lock" : "warning"} />
              {say(passkey.prf ? words.opensData : words.cannotOpenData, locale)}
            </span>
          </>
        ) : (
          <SkeletonValue width="14ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
        )}
      </div>
    </Card>
  );
}

/** The list once the passkeys are there, with its instant changes. */
function LoadedPasskeys({
  locale,
  passkeys,
  readPasskeyPage,
  startPasskeyRegistration,
  completePasskeyRegistration,
  deletePasskey,
  setRequired,
  onPasskeyAdded,
}: PasskeyPanelProperties) {
  const first = use(passkeys);
  const pages = usePagedList(first, readPasskeyPage, ({ authenticationMethodId }) => authenticationMethodId);
  const run = useScreenAction(locale);
  const { notify } = useToast();
  const [deleting, setDeleting] = useState<string[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<Page<ListedPasskey> | null>(null);

  const remove = async (id: string) => {
    setAsking(null);
    setDeleting((before) => [...before, id]);
    if (!(await run(() => deletePasskey(id), ACCOUNT_WORDS.common.deleted)))
      setDeleting((before) => before.filter((deleted) => deleted !== id));
  };

  const add = async () => {
    setAdding(true);
    const started = await startPasskeyRegistration();
    if (!("options" in started)) {
      setAdding(false);
      return notify(explainRefusal(started, locale), "error");
    }
    let made: Awaited<ReturnType<typeof registerPasskey>>;
    try {
      made = await registerPasskey(started.options);
    } catch {
      setAdding(false);
      return notify(explainRefusal({ reason: "passkey-canceled" }, locale), "error");
    }
    setAdded(first);
    const done = await run(
      () => completePasskeyRegistration({ response: made.response, required: false }),
      ACCOUNT_WORDS.common.added,
    );
    setAdding(false);
    if (!done) return setAdded(null);
    if (made.prfOutput && onPasskeyAdded) onPasskeyAdded(made.prfOutput);
  };

  const shown = pages.items!.filter(({ authenticationMethodId }) => !deleting.includes(authenticationMethodId));
  const pending = Object.is(added, first);
  return (
    <>
      {shown.length === 0 && !pending ? (
        <Card>
          <p className={styles.empty}>{say(words.none, locale)}</p>
        </Card>
      ) : (
        <ul className={styles.list}>
          {shown.map((passkey) => (
            <li key={passkey.authenticationMethodId}>
              <PasskeyCard
                locale={locale}
                passkey={passkey}
                onRequired={(required) =>
                  run(
                    () => setRequired({ authenticationMethodId: passkey.authenticationMethodId, required }),
                    ACCOUNT_WORDS.common.saved,
                  )
                }
                onDelete={() => setAsking(passkey.authenticationMethodId)}
              />
            </li>
          ))}
          {pages.loading && (
            <li>
              <PasskeyCard locale={locale} />
            </li>
          )}
          {pending && (
            <li>
              <PasskeyCard locale={locale} pending />
            </li>
          )}
        </ul>
      )}
      {pages.sentinel}
      <div className={styles.add}>
        <WayButton
          way={{ action: "passkey", way: "create" }}
          icon="plus"
          pending={adding}
          pendingLabel={say(words.waiting, locale)}
          onClick={() => void add()}
        >
          {say(words.add, locale)}
        </WayButton>
      </div>
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={say(words.deleteTitle, locale)}
        closeLabel={say(ACCOUNT_WORDS.common.close, locale)}
      >
        <div className={styles.question}>
          <p>{say(words.deleteText, locale)}</p>
          <div className={styles.buttons}>
            <Button look="secondary" onClick={() => setAsking(null)}>
              {say(ACCOUNT_WORDS.common.cancel, locale)}
            </Button>
            <Button icon="trash" onClick={() => void remove(asking!)}>
              {say(ACCOUNT_WORDS.common.delete, locale)}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

/**
 * The account's passkeys, one card each: when it was added, whether it can open the account's encrypted data (its
 * device gives PRF), a Required switch (flips at once, back if refused) and Delete (asked first, then gone at once,
 * back if refused). "Add Passkey" asks the device to make one (`registerPasskey`) and shows it at once; a PRF output
 * the device gave goes only to `onPasskeyAdded`, never to the server. A page at a time: the next as the list's end
 * scrolls near. Sits in the Authentication area beside `AuthenticatorApplicationList`.
 *
 * @example
 * <PasskeyPanel locale="en" passkeys={read()} readPasskeyPage={readPage} startPasskeyRegistration={start} completePasskeyRegistration={complete} deletePasskey={remove} setRequired={setRequired} />
 */
export function PasskeyPanel(properties: PasskeyPanelProperties) {
  const { locale } = properties;
  return (
    <Suspense
      fallback={
        <>
          <ul className={styles.list}>
            <li>
              <PasskeyCard locale={locale} />
            </li>
          </ul>
          <div className={styles.add}>
            <Button icon="plus" disabled>
              {say(words.add, locale)}
            </Button>
          </div>
        </>
      }
    >
      <LoadedPasskeys {...properties} />
    </Suspense>
  );
}
