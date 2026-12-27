"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { goToReturnAddress } from "@sharadox/account-web-library/return-address-go";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Solution } from "@sharadox/protection-web-library/proof-of-work/type";
import { Icon } from "@sharadox/icon-web-library/icon";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { useToast } from "@sharadox/interface-web-library/toast";
import { formatClock, useCountdown } from "@sharadox/account-web-library/account-countdown";
import { checkAccountName, ACCOUNT_NAME_MAXIMUM_LENGTH } from "@sharadox/account-web-library/account-name";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { CodeDialog } from "@sharadox/account-web-library/code-dialog";
import { checkIdentifier, IDENTIFIER_MAXIMUM_LENGTH } from "@sharadox/account-web-library/identifier";
import { useSolutions } from "@sharadox/account-web-library/solution-prepare";
import { authenticateWithPasskey } from "@sharadox/account-web-library/passkey-browser";
import styles from "./index.module.scss";
import type { AccountLocale } from "@sharadox/account-web-library/account-words/type";
import type {
  AuthenticationRefusal,
  AuthenticationScreenActions,
  AuthenticationScreenMethod,
  AuthenticationScreenProperties,
  AuthenticationScreenView,
} from "@sharadox/account-web-library/authentication-screen/type";
import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";

const words = ACCOUNT_WORDS.authentication;
const creation = ACCOUNT_WORDS.createAccount;

/** How long typing must pause before an Identifier's availability is asked. */
const AVAILABILITY_PAUSE_MILLISECONDS = 400;

/** Any failure reads as a general refusal. */
const failed = (): AuthenticationRefusal => ({ status: "refused", reason: "failed" });

/** One method to prove: its own card, with its buttons and (an Email's) countdowns. */
function MethodCard({
  locale,
  method,
  sending,
  waiting,
  passkeys,
  onSend,
  onEnter,
  onPasskey,
}: {
  locale: AccountLocale;
  method: AuthenticationScreenMethod;
  sending: boolean;
  /** Whether its passkey ceremony is under way. */
  waiting: boolean;
  /** Whether the site offers passkeys. */
  passkeys: boolean;
  onSend: () => void;
  onEnter: () => void;
  onPasskey: () => void;
}) {
  const left = useCountdown(method.expiresAt);
  const wait = useCountdown(method.resendAt);
  const live = left !== undefined && left > 0;
  const enter = (
    <Button look={method.type === "email" ? "secondary" : "primary"} onClick={onEnter}>
      {say(words.enterCode, locale)}
    </Button>
  );
  let action;
  if (method.proven)
    action = (
      <span className={styles.proven}>
        <Icon name="check" />
        {say(words.proven, locale)}
      </span>
    );
  else if (method.type === "authenticator-application") action = enter;
  else if (method.type === "passkey")
    action = (
      <Button
        icon="key"
        pending={waiting}
        pendingLabel={say(words.passkeyWaiting, locale)}
        disabled={!passkeys}
        onClick={onPasskey}
      >
        {say(words.usePasskey, locale)}
      </Button>
    );
  else
    action = (
      <span className={styles.buttons}>
        {live && enter}
        <Button
          look={live ? "plain" : "primary"}
          pending={sending}
          pendingLabel={say(words.sending, locale)}
          disabled={Boolean(wait)}
          onClick={onSend}
        >
          {left === undefined
            ? say(words.sendCode, locale)
            : wait
              ? `${say(ACCOUNT_WORDS.code.resendIn, locale)} ${formatClock(wait)}`
              : say(ACCOUNT_WORDS.code.resend, locale)}
        </Button>
      </span>
    );
  return (
    <article className={styles.method}>
      <Card
        title={say(
          method.type === "email"
            ? ACCOUNT_WORDS.account.email
            : method.type === "passkey"
              ? ACCOUNT_WORDS.account.passkey
              : ACCOUNT_WORDS.account.authenticatorApplication,
          locale,
        )}
        description={
          method.type === "email" ? method.hint : method.type === "passkey" ? say(words.passkeyText, locale) : undefined
        }
        action={action}
      >
        {live && !method.proven && (
          <p className={styles.countdown}>
            {say(ACCOUNT_WORDS.code.expiresIn, locale)} {formatClock(left)}
          </p>
        )}
      </Card>
    </article>
  );
}

/** Create Account: a Name and an Identifier (its availability checked as it's typed); nothing is stored before. */
function CreateAccountForm({
  locale,
  ticket,
  rulesHref,
  identifierAvailability,
  nextSolution,
  lifetime,
  onCreate,
}: {
  locale: AccountLocale;
  ticket: string;
  rulesHref?: string;
  identifierAvailability: AuthenticationScreenActions["identifierAvailability"];
  /** The page's next proof-of-work solution (each check spends one). */
  nextSolution: () => Promise<Solution>;
  /** The box about the new Access's lifetime. */
  lifetime: ReactNode;
  onCreate: (name: string, identifier: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [availability, setAvailability] = useState<
    { state: "idle" } | { state: "checking" } | { state: "available" } | { state: "refused"; message: string }
  >({ state: "idle" });
  const [pending, setPending] = useState(false);
  const value = identifier.trim().replace(/^@/, "");
  const nameCheck = checkAccountName(name);
  const valid = value !== "" && checkIdentifier(value).valid;

  useEffect(() => {
    if (!valid) return setAvailability({ state: "idle" });
    setAvailability({ state: "checking" });
    let current = true;
    const timer = setTimeout(() => {
      void nextSolution()
        .then((solution) => identifierAvailability({ ticket, value, solution }))
        .catch(() => ({ available: false as const, reason: "failed" }))
        .then((answer) => {
          if (!current) return;
          setAvailability(
            answer.available ? { state: "available" } : { state: "refused", message: explainRefusal(answer, locale) },
          );
        });
    }, AVAILABILITY_PAUSE_MILLISECONDS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [valid, value, ticket, identifierAvailability, nextSolution, locale]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    await onCreate((nameCheck as { name: string }).name, value);
    setPending(false);
  };

  const identifierError =
    value !== "" && !valid
      ? say(ACCOUNT_WORDS.error.identifierInvalid, locale)
      : availability.state === "refused"
        ? availability.message
        : null;
  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)}>
      <TextField
        label={say(creation.name, locale)}
        tip={{ text: say(creation.nameTip, locale), label: say(ACCOUNT_WORDS.common.tip, locale) }}
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={ACCOUNT_NAME_MAXIMUM_LENGTH}
        autoComplete="name"
        autoFocus
      />
      <TextField
        label={say(creation.identifier, locale)}
        tip={{ text: say(creation.identifierTip, locale), label: say(ACCOUNT_WORDS.common.tip, locale) }}
        prefix="@"
        value={identifier}
        onChange={(event) => setIdentifier(event.target.value)}
        maxLength={IDENTIFIER_MAXIMUM_LENGTH + 1}
        autoComplete="username"
        hint={
          availability.state === "checking"
            ? say(creation.checking, locale)
            : availability.state === "available"
              ? say(creation.available, locale)
              : undefined
        }
        error={identifierError}
      />
      {lifetime}
      {rulesHref && (
        <Link href={rulesHref} className={styles.rules}>
          {say(creation.rules, locale)}
        </Link>
      )}
      <Button
        type="submit"
        pending={pending}
        pendingLabel={say(ACCOUNT_WORDS.common.creating, locale)}
        disabled={!nameCheck.valid || availability.state !== "available"}
      >
        {say(ACCOUNT_WORDS.account.createAccount, locale)}
      </Button>
    </form>
  );
}

/**
 * The one place for every Authentication: signing in, creating an Account, and an Action that needs one, going back
 * to `returnAddress` afterwards. Signed out, buttons pick how to identify the Account (Identifier or Email); then the
 * field, with an unchecked box "Delete this Access after 30 days" (the new Access never expires otherwise); then the
 * Authentication Methods to prove, each its own card: an Email's code is sent only when its Send Code button is
 * pressed, typed in a dialog (one box per digit) with countdowns to its expiry and to a new code; an Authenticator
 * Application's code is typed without sending. Every method shows at once, nothing to open first: with every Required
 * method proven (or, with none Required, any one of them), it completes. An Email without an Account asks for a Name and an Identifier (checked as
 * it's typed, with the same box) and stores the Account only then. It follows the views it is given, so it never shows
 * whether an Account exists. With `startAction` (an Action's Authentication), it starts at once: no buttons to pick,
 * no box. Every step sends a proof-of-work solution, solved in the background from the page's load (`useSolutions`).
 * With `startPasskey`, "Sign In With a Passkey" needs no Identifier (the device's passkey names the Account), and the
 * Account's passkeys are listed with Use Passkey; a passkey that gives PRF hands its output, kept in memory only, to
 * `onPasskeyUnlock` with the Account's id (never sent anywhere).
 *
 * @example
 * <AuthenticationScreen locale="en" returnAddress={returnAddress} rulesHref="/en/rules" {...actions} />
 */
export function AuthenticationScreen({
  locale,
  returnAddress,
  rulesHref,
  challenge,
  start,
  startAction,
  startPasskey,
  requestCode,
  prove,
  complete,
  identifierAvailability,
  createAccount,
  onPasskeyUnlock,
}: AuthenticationScreenProperties) {
  const router = useRouter();
  const { notify } = useToast();
  const nextSolution = useSolutions(challenge);
  const action = startAction !== undefined;
  const [view, setView] = useState<AuthenticationScreenView | null>(null);
  const [actionStart, setActionStart] = useState(0);
  const [actionRefusal, setActionRefusal] = useState<string | null>(null);
  const [deleteAfterThirtyDays, setDeleteAfterThirtyDays] = useState(false);
  const [by, setBy] = useState<"identifier" | "email" | null>(null);
  const [typed, setTyped] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ reference: string; open: boolean } | null>(null);
  const [completing, setCompleting] = useState(false);

  // Next.js keeps a page left hidden (React's Activity), with its state: once hidden (signed in, or left), the screen
  // goes back to its beginning, so coming back (after signing out, say) never shows the last account's steps.
  useEffect(
    () => () => {
      setView(null);
      setActionRefusal(null);
      setDeleteAfterThirtyDays(false);
      setBy(null);
      setTyped("");
      setFieldError(null);
      setStarting(false);
      setSending(null);
      setWaiting(null);
      setAsking(null);
      setCompleting(false);
    },
    [],
  );

  // An Action's Authentication starts at once (and again after a ticket ran out, or on Try Again).
  useEffect(() => {
    if (!startAction) return;
    let current = true;
    setActionRefusal(null);
    void nextSolution()
      .then((solution) => startAction({ solution }))
      .catch(failed)
      .then((answer) => {
        if (!current) return;
        if (answer.status === "started") return setView(answer.view);
        const message = explainRefusal(answer, locale);
        setActionRefusal(message);
        notify(message, "error");
      });
    return () => {
      current = false;
    };
  }, [startAction, actionStart, nextSolution, locale, notify]);

  const restart = () => {
    setAsking(null);
    setView(null);
    if (action) return setActionStart((count) => count + 1);
    setBy(null);
    setTyped("");
  };

  /** A refusal's words; a ticket that ran out starts again. */
  const refused = (answer: AuthenticationRefusal) => {
    if (answer.reason === "ticket") restart();
    return explainRefusal(answer, locale);
  };

  const leave = (done: string) => {
    notify(done, "success");
    goToReturnAddress(returnAddress, router);
  };

  const finish = async (ticket: string) => {
    setCompleting(true);
    const answer = await nextSolution()
      .then((solution) => complete({ ticket, solution, deleteAfterThirtyDays }))
      .catch(failed);
    setCompleting(false);
    if (answer.status === "refused") return notify(refused(answer), "error");
    leave(say(answer.status === "signed-in" ? words.signedIn : words.authenticated, locale));
  };

  const follow = (next: AuthenticationScreenView) => {
    setView(next);
    if (next.step === "complete") void finish(next.ticket);
  };

  const begin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = typed.trim();
    setStarting(true);
    setFieldError(null);
    const identification =
      by === "email"
        ? { type: "email" as const, address: value }
        : { type: "identifier" as const, value: value.replace(/^@/, "") };
    const answer = await nextSolution()
      .then((solution) => start({ identification, solution }))
      .catch(failed);
    setStarting(false);
    if (answer.status === "refused") return setFieldError(explainRefusal(answer, locale));
    follow(answer.view);
  };

  /** Proves a passkey method: its options (given, or asked for), the device's answer, then the proof. */
  const passkey = async (ticket: string, reference: string, given?: PublicKeyCredentialRequestOptionsJSON) => {
    setWaiting(reference);
    let options = given;
    if (!options) {
      const answer = await nextSolution()
        .then((solution) => startPasskey!({ ticket, reference, solution }))
        .catch(failed);
      if (answer.status === "refused") {
        setWaiting(null);
        return notify(refused(answer), "error");
      }
      options = answer.options;
    }
    let result: Awaited<ReturnType<typeof authenticateWithPasskey>>;
    try {
      result = await authenticateWithPasskey(options);
    } catch {
      setWaiting(null);
      return notify(explainRefusal({ reason: "passkey-canceled" }, locale), "error");
    }
    const answer = await nextSolution()
      .then((solution) => prove({ ticket, reference, response: result.response, solution }))
      .catch(failed);
    setWaiting(null);
    if (answer.status === "refused") return notify(refused(answer), "error");
    // The PRF output stays in this page's memory: only the site's end-to-end encryption gets it.
    if (result.prfOutput && answer.accountId && onPasskeyUnlock) onPasskeyUnlock(result.prfOutput, answer.accountId);
    follow(answer.view);
  };

  /** Sign In With a Passkey: no Identifier; the start gives the options, and the ceremony follows at once. */
  const beginPasskey = async () => {
    setStarting(true);
    const answer = await nextSolution()
      .then((solution) => start({ identification: { type: "passkey" }, solution }))
      .catch(failed);
    setStarting(false);
    if (answer.status === "refused") return notify(explainRefusal(answer, locale), "error");
    setView(answer.view);
    void passkey(answer.view.ticket, answer.view.methods[0]!.reference, answer.view.passkeyOptions);
  };

  /** Sends a code to a method: null once sent, or why not. */
  const send = async (reference: string): Promise<string | null> => {
    setSending(reference);
    const answer = await nextSolution()
      .then((solution) => requestCode({ ticket: view!.ticket, reference, solution }))
      .catch(failed);
    setSending(null);
    if (answer.status === "refused") return refused(answer);
    setView(answer.view);
    return null;
  };

  const sendFromCard = async (reference: string) => {
    const refusal = await send(reference);
    if (refusal) return notify(refusal, "error");
    setAsking({ reference, open: true });
  };

  const check = async (code: string): Promise<string | null> => {
    const reference = asking!.reference;
    const answer = await nextSolution()
      .then((solution) => prove({ ticket: view!.ticket, reference, code, solution }))
      .catch(failed);
    if (answer.status === "refused") return refused(answer);
    setAsking({ reference, open: false });
    follow(answer.view);
    return null;
  };

  const create = async (name: string, identifier: string) => {
    const answer = await nextSolution()
      .then((solution) => createAccount({ ticket: view!.ticket, name, identifier, solution, deleteAfterThirtyDays }))
      .catch(failed);
    if (answer.status === "refused") return notify(refused(answer), "error");
    leave(say(words.created, locale));
  };

  const heading = (title: string, text: string) => (
    <header className={styles.header}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.text}>{text}</p>
    </header>
  );

  // Only Sign In and Create Account make an Access: an Action's Authentication has no box.
  const lifetime = (
    <Checkbox
      label={say(words.deleteAfterThirtyDays, locale)}
      checked={deleteAfterThirtyDays}
      onChange={(event) => setDeleteAfterThirtyDays(event.target.checked)}
    />
  );

  if (view === null && action)
    return (
      <AuthenticationFallback
        locale={locale}
        refusal={actionRefusal}
        onRetry={() => setActionStart((count) => count + 1)}
      />
    );

  if (view === null)
    return (
      <section className={styles.screen}>
        {heading(say(words.title, locale), say(words.text, locale))}
        {by === null ? (
          <div className={styles.picks} role="group" aria-label={say(words.pick, locale)}>
            <p className={styles.label}>{say(words.pick, locale)}</p>
            <Button look="secondary" icon="user" onClick={() => setBy("identifier")}>
              {say(words.byIdentifier, locale)}
            </Button>
            <Button look="secondary" icon="email" onClick={() => setBy("email")}>
              {say(words.byEmail, locale)}
            </Button>
            {startPasskey && (
              <Button
                icon="key"
                pending={starting}
                pendingLabel={say(words.passkeyWaiting, locale)}
                onClick={() => void beginPasskey()}
              >
                {say(words.byPasskey, locale)}
              </Button>
            )}
          </div>
        ) : (
          <form className={styles.form} noValidate onSubmit={(event) => void begin(event)}>
            {by === "email" ? (
              <TextField
                key="email"
                label={say(words.emailLabel, locale)}
                type="email"
                inputMode="email"
                autoComplete="email"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                error={fieldError}
                autoFocus
              />
            ) : (
              <TextField
                key="identifier"
                label={say(words.identifierLabel, locale)}
                prefix="@"
                autoComplete="username"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                error={fieldError}
                autoFocus
              />
            )}
            {lifetime}
            <Button type="submit" pending={starting} pendingLabel={say(ACCOUNT_WORDS.common.working, locale)}>
              {say(ACCOUNT_WORDS.common.continue, locale)}
            </Button>
            <Button
              look="plain"
              onClick={() => {
                setBy(null);
                setTyped("");
                setFieldError(null);
              }}
            >
              {say(words.other, locale)}
            </Button>
          </form>
        )}
      </section>
    );

  if (view.step === "create-account")
    return (
      <section className={styles.screen}>
        {heading(say(creation.title, locale), say(creation.text, locale))}
        <CreateAccountForm
          locale={locale}
          ticket={view.ticket}
          rulesHref={rulesHref}
          identifierAvailability={identifierAvailability}
          nextSolution={nextSolution}
          lifetime={lifetime}
          onCreate={create}
        />
      </section>
    );

  const asked = view.methods.find(({ reference }) => reference === asking?.reference);
  return (
    <section className={styles.screen}>
      {action
        ? heading(say(words.actionTitle, locale), say(words.actionText, locale))
        : heading(
            say(words.methodsTitle, locale),
            say(view.rule === "all" ? words.methodsAll : words.methodsAny, locale),
          )}
      {action && (
        <p className={styles.text}>{say(view.rule === "all" ? words.methodsAll : words.methodsAny, locale)}</p>
      )}
      <div className={styles.methods}>
        {view.methods.map((method) => (
          <MethodCard
            key={method.reference}
            locale={locale}
            method={method}
            sending={sending === method.reference}
            waiting={waiting === method.reference}
            passkeys={startPasskey !== undefined}
            onSend={() => void sendFromCard(method.reference)}
            onEnter={() => setAsking({ reference: method.reference, open: true })}
            onPasskey={() => void passkey(view.ticket, method.reference)}
          />
        ))}
      </div>
      <p className={styles.status} aria-live="polite">
        {completing && say(words.completing, locale)}
      </p>
      <CodeDialog
        locale={locale}
        open={Boolean(asking?.open && asked)}
        onClose={() => setAsking((before) => ({ ...before!, open: false }))}
        title={say(asked?.type === "email" ? words.checkEmail : words.enterCode, locale)}
        text={
          asked?.type === "email" ? (
            <p>
              {say(words.emailText, locale)} <strong>{asked.hint}</strong>
            </p>
          ) : (
            <p>{say(words.authenticatorText, locale)}</p>
          )
        }
        onSubmit={check}
        expiresAt={asked?.expiresAt}
        resendAt={asked?.resendAt}
        onResend={asked?.type === "email" ? () => send(asked.reference) : undefined}
      />
    </section>
  );
}

/**
 * An Action's Authentication while it starts: its heading at once, a skeleton for the methods; if it can't start,
 * why, with Try Again.
 */
function AuthenticationFallback({
  locale,
  refusal,
  onRetry,
}: {
  locale: AccountLocale;
  refusal: string | null;
  onRetry: () => void;
}) {
  return (
    <section className={styles.screen}>
      <header className={styles.header}>
        <h1 className={styles.title}>{say(words.actionTitle, locale)}</h1>
        <p className={styles.text}>{say(words.actionText, locale)}</p>
      </header>
      <div className={styles.methods}>
        <Card>
          {refusal === null ? (
            <SkeletonValue width="16ch" label={say(words.loading, locale)} />
          ) : (
            <div className={styles.refusal}>
              <p className={styles.text}>{refusal}</p>
              <Button onClick={onRetry}>{say(words.tryAgain, locale)}</Button>
            </div>
          )}
        </Card>
      </div>
    </section>
  );
}
