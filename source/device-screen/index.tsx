"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { AccountAvatar } from "@sharadox/account-web-library/account-avatar";
import { useAccountAction } from "@sharadox/account-web-library/account-action";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { ScopeList } from "@sharadox/account-web-library/scope-list";
import type { DeviceAsked, DeviceScreenProperties } from "@sharadox/account-web-library/device-screen/type";
import styles from "./index.module.scss";

/**
 * Where a person allows a program on another screen: they type the code it shows, see who asks, from where and for
 * what, then allow it or not.
 *
 * @example
 * <DeviceScreen locale="en" account={account} find={find} decide={decide} />
 */
export function DeviceScreen({ locale, account, code: first = "", find, decide }: DeviceScreenProperties) {
  const words = ACCOUNT_WORDS.device;
  const asking = ACCOUNT_WORDS.authorization;
  const { submit } = useAccountAction();
  const [code, setCode] = useState(first);
  const [asked, setAsked] = useState<DeviceAsked | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [decided, setDecided] = useState<boolean | null>(null);

  const look = async (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) return setError(say(words.codeNeeded, locale));
    setPending("look");
    setError(await submit(() => find(code), { refresh: false, onDone: setAsked }));
    setPending(null);
  };
  const choose = async (approved: boolean) => {
    setPending(approved ? "allow" : "deny");
    setError(await submit(() => decide(code, approved), { refresh: false, onDone: () => setDecided(approved) }));
    setPending(null);
  };

  if (decided !== null)
    return (
      <section className={styles.screen}>
        <h1 className={styles.title}>{say(decided ? words.allowedTitle : words.deniedTitle, locale)}</h1>
        <p className={styles.text} role="status">
          {say(decided ? words.allowed : words.denied, locale)}
        </p>
      </section>
    );
  if (!asked)
    return (
      <form className={styles.screen} onSubmit={(event) => void look(event)} noValidate>
        <h1 className={styles.title}>{say(words.title, locale)}</h1>
        <p className={styles.text}>{say(words.text, locale)}</p>
        <TextField
          label={say(words.code, locale)}
          name="code"
          value={code}
          onChange={(event) => setCode(event.currentTarget.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          error={error}
        />
        <Button type="submit" pending={pending === "look"} pendingLabel={say(asking.working, locale)}>
          {say(ACCOUNT_WORDS.signIn.continue, locale)}
        </Button>
      </form>
    );
  return (
    <section className={styles.screen}>
      <h1 className={styles.title}>
        {say(asking.allowBefore, locale)} {asked.client.name} {say(asking.allowAfter, locale)}
      </h1>
      <div className={styles.account}>
        <AccountAvatar name={account.name} pictureUrl={account.pictureUrl} />
        <span className={styles.names}>
          <strong>{account.name}</strong>
          <span>@{account.identifier}</span>
        </span>
      </div>
      {!asked.client.trusted && <p className={styles.warning}>{say(asking.foreign, locale)}</p>}
      {asked.address && (
        <p className={styles.text}>
          {say(asking.from, locale)} <strong>{asked.address}</strong>
        </p>
      )}
      {asked.userAgent && <p className={styles.small}>{asked.userAgent}</p>}
      <p className={styles.text}>{say(asking.will, locale)}</p>
      <ScopeList locale={locale} scope={asked.scope} />
      <div className={styles.actions}>
        <Button
          pending={pending === "allow"}
          pendingLabel={say(asking.working, locale)}
          disabled={pending !== null && pending !== "allow"}
          onClick={() => void choose(true)}
        >
          {say(asking.allow, locale)}
        </Button>
        <Button
          look="secondary"
          pending={pending === "deny"}
          pendingLabel={say(asking.working, locale)}
          disabled={pending !== null && pending !== "deny"}
          onClick={() => void choose(false)}
        >
          {say(asking.deny, locale)}
        </Button>
      </div>
      {error && (
        <p className={styles.warning} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
