"use client";
import Link from "next/link";
import { Suspense, use, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { SkeletonValue } from "@sharadox/interface-web-library/skeleton-value";
import { AccountAvatar } from "@sharadox/account-web-library/account-avatar";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import type {
  AuthorizationRequestView,
  AuthorizationScreenAnswer,
  AuthorizationScreenProperties,
} from "@sharadox/account-web-library/authorization-screen/type";
import styles from "./index.module.scss";

const words = ACCOUNT_WORDS.signInWithApplication;

type Shown = Omit<AuthorizationScreenProperties, "request"> & { request?: AuthorizationRequestView };

/** The screen, with the request or (still on its way) skeletons and disabled buttons. */
function AuthorizationView({ locale, request, words: keys, proceed, cancel, addAccountHref }: Shown) {
  const [pending, setPending] = useState<"proceed" | "cancel" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = say(ACCOUNT_WORDS.common.loading, locale);

  const run = async (name: "proceed" | "cancel", action: () => Promise<AuthorizationScreenAnswer>) => {
    setPending(name);
    setError(null);
    const answer = await action().catch((): AuthorizationScreenAnswer => ({ reason: "failed" }));
    // Leaving takes a moment: the loader stays until the page goes.
    if ("status" in answer) return window.location.assign(answer.address);
    setPending(null);
    setError(explainRefusal(answer, locale));
  };

  const button = (name: "proceed" | "cancel", label: string, action: () => Promise<AuthorizationScreenAnswer>) => (
    <Button
      look={name === "proceed" ? "primary" : "secondary"}
      pending={pending === name}
      pendingLabel={say(words.leaving, locale)}
      disabled={!request || (pending !== null && pending !== name)}
      onClick={() => void run(name, action)}
    >
      {label}
    </Button>
  );

  return (
    <section className={styles.screen}>
      <h1 className={styles.title}>{say(words.title, locale)}</h1>
      <p className={styles.lead}>
        <strong className={styles.application}>
          {request ? (
            identifierWord(keys, request.applicationIdentifier)
          ) : (
            <SkeletonValue width="10ch" label={loading} />
          )}
        </strong>{" "}
        {say(words.asks, locale)}
      </p>
      <p className={styles.label}>{say(words.as, locale)}</p>
      <div className={styles.account}>
        {request ? (
          <AccountAvatar name={request.account.name} avatarUrl={request.account.avatarUrl} size={44} />
        ) : (
          <SkeletonValue circle={44} />
        )}
        <span className={styles.names}>
          <strong>{request ? request.account.name : <SkeletonValue width="12ch" />}</strong>
          <span>{request ? `@${request.account.identifier}` : <SkeletonValue width="8ch" />}</span>
        </span>
      </div>
      <p className={styles.label}>
        {say(words.to, locale)}{" "}
        <strong className={styles.host}>{request ? request.returnHost : <SkeletonValue width="14ch" />}</strong>
      </p>
      <div className={styles.actions}>
        {button("proceed", say(ACCOUNT_WORDS.common.continue, locale), proceed)}
        {button("cancel", say(ACCOUNT_WORDS.common.cancel, locale), cancel)}
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <Link href={addAccountHref} prefetch={false} className={styles.another}>
        {say(words.another, locale)}
      </Link>
    </section>
  );
}

/** The screen once the request is there. */
function LoadedAuthorization({ request, ...properties }: AuthorizationScreenProperties) {
  return <AuthorizationView {...properties} request={use(request)} />;
}

/**
 * Sign In with an Application (the authorization request page): which account signs in, which Application asks,
 * and where it goes back, with Continue and Cancel (each with its loader until the page leaves for the Application)
 * and Use Another Account. The screen shows at once; the request streams in.
 *
 * @example
 * <AuthorizationScreen locale="en" request={readRequest()} words={words} proceed={proceed} cancel={cancel} addAccountHref="/en/account/authentication?return=…" />
 */
export function AuthorizationScreen(properties: AuthorizationScreenProperties) {
  return (
    <Suspense fallback={<AuthorizationView {...properties} request={undefined} />}>
      <LoadedAuthorization {...properties} />
    </Suspense>
  );
}
