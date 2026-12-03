"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { AccountAvatar } from "@sharadox/account-web-library/account-avatar";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import styles from "./index.module.scss";
import type { SignOutScreenProperties } from "@sharadox/account-web-library/sign-out-screen/type";

const ALL = "";

/**
 * Asks before signing out, when an application sends a person here for it: one of this browser's accounts, or all of
 * them. Nobody is signed out by just opening it.
 *
 * @example
 * <SignOutScreen locale="en" from="Platform" accounts={accounts} stayHref="/en" signOut={signOut} />
 */
export function SignOutScreen({ locale, from, accounts, stayHref, signOut }: SignOutScreenProperties) {
  const words = ACCOUNT_WORDS.signOut;
  const [chosen, setChosen] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const leave = (account: string) => {
    const form = new FormData();
    form.set("account", account);
    setChosen(account);
    start(() => signOut(form));
  };
  return (
    <section className={styles.screen}>
      <h1 className={styles.title}>{say(words.title, locale)}</h1>
      {from && (
        <p className={styles.text}>
          {say(words.from, locale)} <strong>{from}</strong>.
        </p>
      )}
      <p className={styles.text}>{say(words.text, locale)}</p>
      {accounts.map((account) => (
        <button
          key={account.accountId}
          type="button"
          className={styles.account}
          disabled={pending}
          aria-busy={(pending && chosen === account.accountId) || undefined}
          onClick={() => leave(account.accountId)}
        >
          <AccountAvatar name={account.name} pictureUrl={account.pictureUrl} />
          <span className={styles.names}>
            <strong>{account.name}</strong>
            <span>@{account.identifier}</span>
          </span>
          {pending && chosen === account.accountId ? (
            <span className={styles.spinner} aria-hidden="true" />
          ) : (
            <span className={styles.leave}>{say(ACCOUNT_WORDS.menu.signOut, locale)}</span>
          )}
        </button>
      ))}
      <div className={styles.actions}>
        {accounts.length > 1 && (
          <Button
            pending={pending && chosen === ALL}
            pendingLabel={say(ACCOUNT_WORDS.authorization.working, locale)}
            disabled={pending}
            onClick={() => leave(ALL)}
          >
            {say(ACCOUNT_WORDS.menu.signOutAll, locale)}
          </Button>
        )}
        <Link href={stayHref} prefetch={false} className={styles.stay}>
          {say(words.stay, locale)}
        </Link>
      </div>
    </section>
  );
}
