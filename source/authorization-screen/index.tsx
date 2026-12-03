"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { AccountAvatar } from "@sharadox/account-web-library/account-avatar";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import type { Words } from "@sharadox/account-web-library/account-words/type";
import type {
  AuthorizationScreenAnswer,
  AuthorizationScreenProperties,
} from "@sharadox/account-web-library/authorization-screen/type";
import styles from "./index.module.scss";

const words = ACCOUNT_WORDS.authorization;
const STANDARD: Record<string, Words> = {
  openid: words.openid,
  profile: words.profile,
  email: words.email,
  offline_access: words.offline,
};

/**
 * When an application asks for a person: which account to use, or whether to allow it, saying who asks, where the
 * answer goes, and exactly what it may do. Every answer leaves the site, back to the application.
 *
 * @example
 * <AuthorizationScreen locale="en" mode="consent" client={client} {...rest} />
 */
export function AuthorizationScreen({
  locale,
  mode,
  client,
  accounts,
  currentId,
  scope,
  useAnotherHref,
  choose,
  approve,
  deny,
}: AuthorizationScreenProperties) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (name: string, action: () => Promise<AuthorizationScreenAnswer>) => {
    setPending(name);
    setError(null);
    const answer = await action().catch(() => ({ status: "refused", reason: "failed" }) as const);
    // Leaving takes a moment: the loader stays until the page goes.
    if (answer.status === "leave") return window.location.assign(answer.address);
    setPending(null);
    setError(answer.reason === "expired" ? say(words.expired, locale) : explainRefusal(answer, locale));
  };

  const asked = scope.length > 1 ? scope.filter(({ key }) => key !== "openid") : scope;
  const current = accounts.filter(({ id }) => id === currentId);
  return (
    <section className={styles.screen}>
      <h1 className={styles.title}>
        {mode === "consent"
          ? `${say(words.allowBefore, locale)} ${client.name} ${say(words.allowAfter, locale)}`
          : `${say(words.which, locale)} ${client.name}?`}
      </h1>
      <p className={styles.from}>
        {say(words.from, locale)} <strong>{client.address}</strong>
      </p>
      {mode === "select-account" ? (
        <div className={styles.accounts}>
          {accounts.map((account) => (
            <button
              key={account.id}
              type="button"
              className={styles.account}
              disabled={pending !== null}
              aria-busy={pending === account.id || undefined}
              onClick={() => void run(account.id, () => choose(account.id))}
            >
              <AccountAvatar name={account.name} pictureUrl={account.pictureUrl} />
              <span className={styles.names}>
                <strong>{account.name}</strong>
                <span>@{account.identifier}</span>
              </span>
              {pending === account.id && <span className={styles.spinner} aria-hidden="true" />}
            </button>
          ))}
        </div>
      ) : (
        <>
          {current.map((account) => (
            <div key={account.id} className={styles.account}>
              <AccountAvatar name={account.name} pictureUrl={account.pictureUrl} />
              <span className={styles.names}>
                <strong>{account.name}</strong>
                <span>@{account.identifier}</span>
              </span>
            </div>
          ))}
          {!client.trusted && <p className={styles.warning}>{say(words.foreign, locale)}</p>}
          <p className={styles.lead}>{say(words.will, locale)}</p>
          <ul className={styles.scope}>
            {asked.map(({ key, text }) => (
              <li key={key}>{STANDARD[key] ? say(STANDARD[key], locale) : (text ?? key)}</li>
            ))}
          </ul>
          <div className={styles.actions}>
            <Button
              pending={pending === "approve"}
              pendingLabel={say(words.working, locale)}
              disabled={pending !== null && pending !== "approve"}
              onClick={() => void run("approve", () => approve(currentId))}
            >
              {say(words.allow, locale)}
            </Button>
            <Button
              look="secondary"
              pending={pending === "deny"}
              pendingLabel={say(words.working, locale)}
              disabled={pending !== null && pending !== "deny"}
              onClick={() => void run("deny", deny)}
            >
              {say(words.deny, locale)}
            </Button>
          </div>
        </>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <Link href={useAnotherHref} prefetch={false} className={styles.another}>
        {say(words.another, locale)}
      </Link>
    </section>
  );
}
