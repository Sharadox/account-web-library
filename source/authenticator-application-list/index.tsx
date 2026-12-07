"use client";
import { Suspense, use, useId, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { CodeBoxes } from "@sharadox/interface-web-library/code-boxes";
import { CopyButton } from "@sharadox/interface-web-library/copy-button";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { WaySwitch } from "@sharadox/account-web-library/way-switch";
import { useToast } from "@sharadox/interface-web-library/toast";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { QrCode } from "@sharadox/account-web-library/qr-code";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type {
  AuthenticatorApplicationListProperties,
  ListedAuthenticatorApplication,
} from "@sharadox/account-web-library/authenticator-application-list/type";
import { usePagedList } from "@sharadox/account-web-library/paged-list";
import type { Page } from "@sharadox/account-web-library/page/type";

type Locale = AuthenticatorApplicationListProperties["locale"];

/** One Authenticator Application's card: when it was added, its Required switch and Remove. */
function MethodCard({
  locale,
  method,
  pending,
  onRequired,
  onRemove,
}: {
  locale: Locale;
  method?: ListedAuthenticatorApplication;
  pending?: boolean;
  onRequired?: (required: boolean) => Promise<boolean>;
  onRemove?: () => void;
}) {
  const ready = method !== undefined && !pending;
  return (
    <Card
      action={
        <div className={styles.buttons}>
          <WaySwitch
            way={{ action: "authentication-method-requirement", way: "write" }}
            label={say(ACCOUNT_WORDS.methods.required, locale)}
            checked={method?.required ?? false}
            disabled={!ready}
            onChange={(required) => onRequired!(required)}
          />
          <WayButton
            way={{ action: "authenticator-application", way: "delete" }}
            look="secondary"
            icon="trash"
            disabled={!ready}
            onClick={onRemove}
          >
            {say(ACCOUNT_WORDS.common.remove, locale)}
          </WayButton>
        </div>
      }
    >
      <div className={styles.method}>
        <strong>{say(ACCOUNT_WORDS.account.authenticatorApplication, locale)}</strong>
        {pending ? (
          <PendingMark label={say(ACCOUNT_WORDS.common.saving, locale)} />
        ) : (
          <span>
            {say(ACCOUNT_WORDS.common.addedOn, locale)}{" "}
            {method ? (
              formatAccountTime(method.createdAt, locale)
            ) : (
              <SkeletonValue width="14ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
            )}
          </span>
        )}
      </div>
    </Card>
  );
}

/** "Add Authenticator Application", then the dialog: the QR code, the key to copy, and the code it shows. */
function MethodAdd({
  locale,
  startAuthenticatorApplication,
  confirmAuthenticatorApplication,
  onAdded,
}: Pick<
  AuthenticatorApplicationListProperties,
  "locale" | "startAuthenticatorApplication" | "confirmAuthenticatorApplication"
> & { onAdded: () => void }) {
  const { notify } = useToast();
  const [starting, setStarting] = useState(false);
  const [setup, setSetup] = useState<{ ticket: string; uri: string; secret: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const errorId = useId();
  const words = ACCOUNT_WORDS.methods;
  const code = ACCOUNT_WORDS.code;

  const start = async () => {
    setStarting(true);
    const answer = await startAuthenticatorApplication();
    setStarting(false);
    if (!("ticket" in answer)) return notify(explainRefusal(answer, locale), "error");
    setError(null);
    setSetup(answer);
  };
  const confirm = async (typed: string) => {
    setChecking(true);
    setError(null);
    const refusal = await confirmAuthenticatorApplication({ ticket: setup!.ticket, code: typed, required: false });
    setChecking(false);
    if (refusal) {
      setError(explainRefusal(refusal, locale));
      return setAttempt(attempt + 1);
    }
    setSetup(null);
    notify(say(ACCOUNT_WORDS.common.added, locale), "success");
    onAdded();
  };

  return (
    <div className={styles.add}>
      <WayButton
        way={{ action: "authenticator-application", way: "create" }}
        icon="plus"
        pending={starting}
        pendingLabel={say(words.preparing, locale)}
        onClick={() => void start()}
      >
        {say(words.addAuthenticator, locale)}
      </WayButton>
      <Dialog
        open={setup !== null}
        onClose={() => setSetup(null)}
        title={say(words.addAuthenticator, locale)}
        closeLabel={say(ACCOUNT_WORDS.common.close, locale)}
      >
        {setup && (
          <div className={styles.setup}>
            <p>{say(words.scan, locale)}</p>
            <QrCode value={setup.uri} label={say(words.qr, locale)} />
            <div className={styles.key}>
              <code>{setup.secret}</code>
              <CopyButton
                value={setup.secret}
                label={say(ACCOUNT_WORDS.common.copy, locale)}
                copiedLabel={say(ACCOUNT_WORDS.common.copied, locale)}
              />
            </div>
            <CodeBoxes
              key={attempt}
              label={say(code.label, locale)}
              digitLabel={say(code.digit, locale)}
              ofLabel={say(code.of, locale)}
              onComplete={(typed) => void confirm(typed)}
              invalid={Boolean(error)}
              disabled={checking}
              describedBy={error ? errorId : undefined}
            />
            {checking && <PendingMark label={say(code.checking, locale)} />}
            {error && (
              <p id={errorId} className={styles.error} role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}

/** The list once the Authenticator Applications are there, with its instant changes. */
function LoadedMethods({
  authenticatorApplications,
  readAuthenticatorApplicationPage,
  ...actions
}: AuthenticatorApplicationListProperties) {
  const { locale, removeAuthenticatorApplication, setRequired } = actions;
  const first = use(authenticatorApplications);
  const pages = usePagedList(
    first,
    readAuthenticatorApplicationPage,
    ({ authenticationMethodId }) => authenticationMethodId,
  );
  const listed = pages.items!;
  const run = useScreenAction(locale);
  const [removing, setRemoving] = useState<string[]>([]);
  const [added, setAdded] = useState<Page<ListedAuthenticatorApplication> | null>(null);

  const remove = async (id: string) => {
    setRemoving((before) => [...before, id]);
    if (!(await run(() => removeAuthenticatorApplication(id), ACCOUNT_WORDS.common.removed)))
      setRemoving((before) => before.filter((removed) => removed !== id));
  };
  const shown = listed.filter(({ authenticationMethodId }) => !removing.includes(authenticationMethodId));
  const adding = Object.is(added, first);
  return (
    <>
      {shown.length === 0 && !adding ? (
        <Card>
          <p className={styles.empty}>{say(ACCOUNT_WORDS.methods.noAuthenticators, locale)}</p>
        </Card>
      ) : (
        <ul className={styles.list}>
          {shown.map((method) => (
            <li key={method.authenticationMethodId}>
              <MethodCard
                locale={locale}
                method={method}
                onRequired={(required) =>
                  run(
                    () => setRequired({ authenticationMethodId: method.authenticationMethodId, required }),
                    ACCOUNT_WORDS.common.saved,
                  )
                }
                onRemove={() => void remove(method.authenticationMethodId)}
              />
            </li>
          ))}
          {pages.loading && (
            <li>
              <MethodCard locale={locale} />
            </li>
          )}
          {adding && (
            <li>
              <MethodCard
                locale={locale}
                pending
                method={{ authenticationMethodId: "", required: false, createdAt: "" }}
              />
            </li>
          )}
        </ul>
      )}
      {pages.sentinel}
      <MethodAdd {...actions} onAdded={() => setAdded(first)} />
    </>
  );
}

/**
 * The account's Authenticator Applications, one card each: when it was added, a Required switch (flips at once, back
 * if refused) and Remove (gone at once, back if refused). "Add Authenticator Application" opens a dialog with the QR
 * code, the key with a copy button, and one box per digit for the code it shows; the new one appears at once. A page
 * at a time: the next as the list's end scrolls near.
 *
 * @example
 * <AuthenticatorApplicationList locale="en" authenticatorApplications={read()} startAuthenticatorApplication={start} confirmAuthenticatorApplication={confirm} removeAuthenticatorApplication={remove} setRequired={setRequired} />
 */
export function AuthenticatorApplicationList(properties: AuthenticatorApplicationListProperties) {
  const { locale } = properties;
  return (
    <Suspense
      fallback={
        <>
          <ul className={styles.list}>
            <li>
              <MethodCard locale={locale} />
            </li>
          </ul>
          <div className={styles.add}>
            <Button icon="plus" disabled>
              {say(ACCOUNT_WORDS.methods.addAuthenticator, locale)}
            </Button>
          </div>
        </>
      }
    >
      <LoadedMethods {...properties} />
    </Suspense>
  );
}
