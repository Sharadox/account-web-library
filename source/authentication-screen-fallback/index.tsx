"use client";
import { Button } from "@sharadox/interface-web-library/button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import styles from "./index.module.scss";
import type { AuthenticationScreenFallbackProperties } from "@sharadox/account-web-library/authentication-screen-fallback/type";

const words = ACCOUNT_WORDS.authentication;

/**
 * The sign-in screen's first view (its heading, then Identifier or Email), which `AuthenticationScreen` draws itself
 * and a site passes as its `Suspense` fallback, so the page keeps its size while the screen streams in (no layout
 * shift: the footer stays where it is). Without `onPick` the buttons are disabled. With `passkey` it shows Sign In With a
 * Passkey as well (pass it whenever the screen gets `startPasskey`).
 *
 * @example
 * <Suspense fallback={<AuthenticationScreenFallback locale={locale} />}>
 *   <Authentication locale={locale} searchParams={searchParams} />
 * </Suspense>
 */
export function AuthenticationScreenFallback({
  locale,
  onPick,
  passkey = false,
  onPasskey,
  passkeyPending = false,
}: AuthenticationScreenFallbackProperties) {
  return (
    <section className={styles.screen}>
      <header className={styles.header}>
        <h1 className={styles.title}>{say(words.title, locale)}</h1>
        <p className={styles.text}>{say(words.text, locale)}</p>
      </header>
      <div className={styles.picks} role="group" aria-label={say(words.pick, locale)}>
        <p className={styles.label}>{say(words.pick, locale)}</p>
        <Button look="secondary" icon="user" disabled={!onPick} onClick={() => onPick?.("identifier")}>
          {say(words.byIdentifier, locale)}
        </Button>
        <Button look="secondary" icon="email" disabled={!onPick} onClick={() => onPick?.("email")}>
          {say(words.byEmail, locale)}
        </Button>
        {passkey && (
          <Button
            icon="key"
            disabled={!onPick || !onPasskey}
            pending={passkeyPending}
            pendingLabel={say(words.passkeyWaiting, locale)}
            onClick={() => onPasskey?.()}
          >
            {say(words.byPasskey, locale)}
          </Button>
        )}
      </div>
    </section>
  );
}
