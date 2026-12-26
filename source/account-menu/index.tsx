"use client";
import Link from "next/link";
import { Suspense, use, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Icon } from "@sharadox/icon-web-library/icon";
import { Button } from "@sharadox/interface-web-library/button";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { CHOOSE_ACCOUNT } from "@sharadox/account-web-library/account-area";
import { AccountAvatar } from "@sharadox/account-web-library/account-avatar";
import { setAvatarPreview } from "@sharadox/account-web-library/avatar-preview";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { INDEX_ROLE } from "@sharadox/account-web-library/role-identifier";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import styles from "./index.module.scss";
import type {
  AccountMenuProperties,
  MenuAccount,
  SignedInAccounts,
} from "@sharadox/account-web-library/account-menu/type";

/** The Avatar's width in the bar. */
const AVATAR_SIZE = 36;

/** An account's Avatar (`preview`: the account in use's, showing a picture just chosen), name and Identifier on one line. */
function Who({ account, size, preview = false }: { account: MenuAccount; size: number; preview?: boolean }) {
  return (
    <>
      <AccountAvatar name={account.name} avatarUrl={account.avatarUrl} size={size} preview={preview} />
      <span className={styles.names}>
        <strong>{account.name}</strong>
        <span>@{account.identifier}</span>
      </span>
    </>
  );
}

/** A menu button that sends its form, with a loader while it's sent (the menu stays open until it's done). */
function SendButton({ className, children }: { className: string | undefined; children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending || undefined}>
      {children}
      {pending && <span className={styles.spinner} aria-hidden="true" />}
    </button>
  );
}

/** The Avatar and its menu, for an account signed in. */
function Menu({
  locale,
  accounts: { current, others },
  words,
  settingsHref,
  addAccountHref,
  switchAccount,
  signOut,
}: Omit<AccountMenuProperties, "accounts"> & { accounts: SignedInAccounts }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const text = ACCOUNT_WORDS.menu;
  const close = () => setOpen(false);
  /** Runs a menu form's server action, then closes the menu. */
  const send = (action: (form: FormData) => Promise<void>) => async (form: FormData) => {
    await action(form);
    close();
  };
  const roles = current.roles.filter(({ roleIdentifier }) => roleIdentifier !== INDEX_ROLE);

  // Sent to #choose-account (an account was just deleted): open on the other accounts, to pick one.
  const several = others.length > 0;
  // A picture previewed for one account is never shown for the next one in use.
  useEffect(() => () => setAvatarPreview(null), [current.accountId]);
  useEffect(() => {
    if (location.hash !== CHOOSE_ACCOUNT || !several) return;
    history.replaceState(null, "", location.pathname + location.search);
    queueMicrotask(() => setOpen(true));
  }, [several]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={root} className={styles.root}>
      {/* The Sign In button's box (the interface's secondary Button, outlined), so the bar keeps one look: the account
          icon without a picture, the picture inside the outline with one, active while the menu is open. */}
      <Button
        ref={button}
        look="secondary"
        className={styles.button}
        aria-expanded={open}
        aria-controls={panel}
        aria-label={`${say(text.open, locale)}: ${current.name}`}
        onClick={() => setOpen(!open)}
      >
        <AccountAvatar
          name={current.name}
          avatarUrl={current.avatarUrl}
          size={AVATAR_SIZE}
          className={styles.picture}
          empty={<Icon name="user" />}
          preview
        />
      </Button>
      {open && (
        <div id={panel} className={styles.panel}>
          <div className={styles.who}>
            <Who account={current} size={44} preview />
          </div>
          {roles.length > 0 && (
            <ul className={styles.chips} aria-label={say(text.roles, locale)}>
              {roles.map(({ applicationIdentifier, roleIdentifier }) => (
                <li key={`${applicationIdentifier}.${roleIdentifier}`}>
                  {identifierWord(words, roleIdentifier, applicationIdentifier)}
                </li>
              ))}
            </ul>
          )}
          <Link href={settingsHref} className={styles.item} onClick={close}>
            <Icon name="settings" />
            {say(text.settings, locale)}
          </Link>
          {several && (
            <div className={styles.group}>
              <p className={styles.heading}>{say(text.switchTo, locale)}</p>
              <p className={styles.text}>{say(text.switchToText, locale)}</p>
              {others.map((account) => (
                <form key={account.accountId} action={send(switchAccount)}>
                  <input type="hidden" name="account" value={account.accountId} />
                  <SendButton className={styles.account}>
                    <Who account={account} size={30} />
                  </SendButton>
                </form>
              ))}
            </div>
          )}
          <div className={styles.group}>
            <Link href={addAccountHref} className={styles.item} onClick={close}>
              <Icon name="plus" />
              {say(text.add, locale)}
            </Link>
            <form action={send(signOut)}>
              <input type="hidden" name="account" value={current.accountId} />
              <SendButton className={styles.item}>
                <Icon name="sign-out" />
                {say(text.signOut, locale)}
              </SendButton>
            </form>
            {several && (
              <form action={send(signOut)}>
                <input type="hidden" name="account" value="" />
                <SendButton className={styles.item}>
                  <Icon name="sign-out" />
                  {say(text.signOutAll, locale)}
                </SendButton>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** The menu once it is known who is signed in (nothing when no one is). */
function KnownMenu({ accounts, ...properties }: AccountMenuProperties) {
  const signedIn = use(accounts);
  return signedIn && <Menu {...properties} accounts={signedIn} />;
}

/**
 * What `AccountMenu` shows while it is not known who is signed in: a circle the Avatar's size, for a piece that waits
 * without a promise (a server render that must end).
 *
 * @example
 * <AccountMenuWaiting locale="en" />
 */
export function AccountMenuWaiting({ locale }: Pick<AccountMenuProperties, "locale">) {
  return <SkeletonValue circle={AVATAR_SIZE} label={say(ACCOUNT_WORDS.menu.loading, locale)} />;
}

/**
 * The signed-in account's Avatar for the site's bar, to the right of its main action button, opening its menu: who
 * it is with its Roles as chips (never the Index one), Account Settings, the browser's other accounts
 * to switch to, Add Account, Sign Out and (with more than one account signed in) Sign Out of All Accounts. Switching and signing out are forms posting to
 * server actions: the menu stays open with a loader on the choice until it's done. Escape, a click outside or a
 * choice closes it; an address ending in `#choose-account` (`CHOOSE_ACCOUNT`) opens it on the other accounts. While
 * it is not known who is signed in, a circle the Avatar's size waits in its place; signed out, nothing shows (the
 * `AccountButton` does).
 *
 * @example
 * <AccountMenu locale="en" accounts={readSignedIn()} words={words} settingsHref="/en" addAccountHref="/en/authentication" switchAccount={switchAccount} signOut={signOut} />
 */
export function AccountMenu(properties: AccountMenuProperties) {
  return (
    <Suspense fallback={<AccountMenuWaiting locale={properties.locale} />}>
      <KnownMenu {...properties} />
    </Suspense>
  );
}
