"use client";
import { Suspense, use, useState, type FormEvent } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { WaySwitch } from "@sharadox/account-web-library/way-switch";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { useToast } from "@sharadox/interface-web-library/toast";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { CodeDialog } from "@sharadox/account-web-library/code-dialog";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import { useSolutions } from "@sharadox/account-web-library/solution-prepare";
import styles from "./index.module.scss";
import type { EmailCodeSent, EmailListProperties, ListedEmail } from "@sharadox/account-web-library/email-list/type";
import { usePagedList } from "@sharadox/account-web-library/paged-list";
import type { Page } from "@sharadox/account-web-library/page/type";

type Actions = Omit<EmailListProperties, "emails">;

/** "Add Email", then the form for the address, then its code in the dialog; `onAdded` once the Email is confirmed. */
function EmailAdd({
  locale,
  challenge,
  requestEmail,
  confirmEmail,
  onAdded,
}: Pick<Actions, "locale" | "challenge" | "requestEmail" | "confirmEmail"> & { onAdded: (address: string) => void }) {
  const nextSolution = useSolutions(challenge);
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<EmailCodeSent | null>(null);
  const words = ACCOUNT_WORDS.methods;

  /** Sends a code to the typed address: the error to show, or null once sent. */
  const send = async (): Promise<string | null> => {
    const answer = await requestEmail({ address: address.trim(), solution: await nextSolution() });
    if (!("contactId" in answer)) return explainRefusal(answer, locale);
    setSent(answer);
    return null;
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    // Refused: on the field and as a notification.
    const refusal = await send();
    if (refusal) notify(refusal, "error");
    setError(refusal);
    setPending(false);
  };
  const confirm = async (code: string) => {
    const refusal = await confirmEmail({ contactId: sent!.contactId, code, required: false });
    if (refusal) return explainRefusal(refusal, locale);
    setSent(null);
    setOpen(false);
    setAddress("");
    notify(say(ACCOUNT_WORDS.common.added, locale), "success");
    onAdded(address.trim());
    return null;
  };
  const close = () => {
    setOpen(false);
    setError(null);
  };

  if (!open)
    return (
      <div className={styles.add}>
        <WayButton way={{ action: "contact", way: "create" }} icon="plus" onClick={() => setOpen(true)}>
          {say(words.addEmail, locale)}
        </WayButton>
      </div>
    );
  return (
    <Card title={say(words.addEmail, locale)} description={say(words.addEmailText, locale)}>
      <form
        className={styles.form}
        onSubmit={(event) => void submit(event)}
        onKeyDown={(event) => {
          if (event.key === "Escape") close();
        }}
      >
        <TextField
          label={say(words.address, locale)}
          type="email"
          name="address"
          autoComplete="email"
          required
          autoFocus
          value={address}
          onChange={(event) => setAddress(event.currentTarget.value)}
          error={error}
        />
        <div className={styles.buttons}>
          <Button type="submit" pending={pending} pendingLabel={say(ACCOUNT_WORDS.authentication.sending, locale)}>
            {say(ACCOUNT_WORDS.common.add, locale)}
          </Button>
          <Button look="secondary" onClick={close} disabled={pending}>
            {say(ACCOUNT_WORDS.common.cancel, locale)}
          </Button>
        </div>
      </form>
      <CodeDialog
        locale={locale}
        open={sent !== null}
        onClose={() => setSent(null)}
        title={say(words.checkEmail, locale)}
        text={
          <p className={styles.text}>
            {say(ACCOUNT_WORDS.authentication.emailText, locale)} <strong>{address.trim()}</strong>
          </p>
        }
        expiresAt={sent?.expiresAt}
        resendAt={sent?.resendAt}
        onSubmit={confirm}
        onResend={send}
      />
    </Card>
  );
}

/** One Email's card: its address and when it was added, its Required switch and Remove. */
function EmailCard({
  locale,
  email,
  pending,
  last = false,
  onRequired,
  onRemove,
}: {
  locale: EmailListProperties["locale"];
  email?: ListedEmail;
  pending?: boolean;
  /** The account's only Email left: it can't be removed (the server refuses it too). */
  last?: boolean;
  onRequired?: (required: boolean) => Promise<boolean>;
  onRemove?: () => void;
}) {
  const ready = email !== undefined && !pending;
  return (
    <Card
      action={
        <div className={styles.buttons}>
          <WaySwitch
            way={{ action: "authentication-method-requirement", way: "write" }}
            label={say(ACCOUNT_WORDS.methods.required, locale)}
            checked={email?.required ?? false}
            disabled={!ready}
            onChange={(required) => onRequired!(required)}
          />
          <WayButton
            way={{ action: "contact", way: "delete" }}
            look="secondary"
            icon="trash"
            disabled={!ready}
            {...(last ? { reason: say(ACCOUNT_WORDS.methods.keepOneContact, locale) } : {})}
            onClick={onRemove}
          >
            {say(ACCOUNT_WORDS.common.remove, locale)}
          </WayButton>
        </div>
      }
    >
      <div className={styles.email}>
        {email ? (
          <strong>{email.address}</strong>
        ) : (
          <SkeletonValue width="22ch" label={say(ACCOUNT_WORDS.common.loading, locale)} />
        )}
        {pending ? (
          <PendingMark label={say(ACCOUNT_WORDS.common.saving, locale)} />
        ) : (
          <span>
            {say(ACCOUNT_WORDS.common.addedOn, locale)}{" "}
            {email ? formatAccountTime(email.createdAt, locale) : <SkeletonValue width="14ch" />}
          </span>
        )}
      </div>
    </Card>
  );
}

/** The list once the Emails are there, with its instant changes. */
function LoadedEmails({ emails, readEmailPage, ...actions }: EmailListProperties) {
  const { locale, removeEmail, setRequired } = actions;
  const first = use(emails);
  const pages = usePagedList(first, readEmailPage, ({ contactId }) => contactId);
  const listed = pages.items!;
  const run = useScreenAction(locale);
  // Emails being removed (hidden at once), and one just added (shown at once) while `over` is still the list given.
  const [removing, setRemoving] = useState<string[]>([]);
  const [added, setAdded] = useState<{ address: string; over: Page<ListedEmail> } | null>(null);

  const remove = async (contactId: string) => {
    setRemoving((before) => [...before, contactId]);
    if (!(await run(() => removeEmail(contactId), ACCOUNT_WORDS.common.removed)))
      setRemoving((before) => before.filter((id) => id !== contactId));
  };
  const shown = listed.filter(({ contactId }) => !removing.includes(contactId));
  // The only Email left (every page read) can't be removed: its Remove is disabled, with a tip saying why.
  const last = pages.complete && shown.length === 1;
  return (
    <>
      <ul className={styles.list}>
        {shown.map((email) => (
          <li key={email.contactId}>
            <EmailCard
              locale={locale}
              email={email}
              last={last}
              onRequired={(required) =>
                run(
                  () => setRequired({ authenticationMethodId: email.authenticationMethodId, required }),
                  ACCOUNT_WORDS.common.saved,
                )
              }
              onRemove={() => void remove(email.contactId)}
            />
          </li>
        ))}
        {pages.loading && (
          <li>
            <EmailCard locale={locale} />
          </li>
        )}
        {added && Object.is(added.over, first) && (
          <li>
            <EmailCard
              locale={locale}
              pending
              email={{
                authenticationMethodId: "",
                contactId: "",
                address: added.address,
                required: false,
                createdAt: "",
              }}
            />
          </li>
        )}
      </ul>
      {pages.sentinel}
      <EmailAdd {...actions} onAdded={(address) => setAdded({ address, over: first })} />
    </>
  );
}

/**
 * The account's Emails, each a Contact and an Authentication Method, one card each: its address, when it was added, a
 * Required switch (flips at once, back if refused) and Remove (gone at once, back if refused; the last Email's is disabled, with a tip: "You Must Keep at Least One
 * Contact Authentication Method", and the server refuses it too).
 * "Add Email" opens the form; the code sent to the new address goes in the code dialog, with its countdowns to expiry
 * and to a new code. Codes need a proof of work, solved invisibly in the background. A page at a time: the next as
 * the list's end scrolls near.
 *
 * @example
 * <EmailList locale="en" emails={readEmails()} challenge={challenge} requestEmail={requestEmail} confirmEmail={confirmEmail} removeEmail={removeEmail} setRequired={setRequired} />
 */
export function EmailList(properties: EmailListProperties) {
  const { locale } = properties;
  return (
    <Suspense
      fallback={
        <>
          <ul className={styles.list}>
            <li>
              <EmailCard locale={locale} />
            </li>
          </ul>
          <div className={styles.add}>
            <Button icon="plus" disabled>
              {say(ACCOUNT_WORDS.methods.addEmail, locale)}
            </Button>
          </div>
        </>
      }
    >
      <LoadedEmails {...properties} />
    </Suspense>
  );
}
