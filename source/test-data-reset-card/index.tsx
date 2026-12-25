"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type { ScreenAnswer } from "@sharadox/account-web-library/screen-action/type";
import type { TestDataResetCardProperties } from "@sharadox/account-web-library/test-data-reset-card/type";

/**
 * Posts to the site's reset route and answers like a screen action: null once done, else why not. A route rather
 * than a server action: the reset signs this browser out, and a server action would draw the page again first (an
 * Account Settings page sends a signed-out visitor away), never answering.
 */
async function post(href: string): Promise<ScreenAnswer> {
  const response = await fetch(href, { method: "POST" });
  const answer = (await response.json()) as { status: "done" } | { status: "refused"; reason: string };
  return answer.status === "done" ? null : { reason: answer.reason };
}

/**
 * Posts to a site built on these accounts (another origin of the domain), with this browser's cookies: null once done,
 * else `dependent-site` (refused, or unreachable: Vercel's login answers without CORS and the browser throws).
 */
async function postDependent(href: string): Promise<ScreenAnswer> {
  try {
    const response = await fetch(href, { method: "POST", credentials: "include" });
    const answer = (await response.json()) as { status: string };
    return answer.status === "done" ? null : { reason: "dependent-site" };
  } catch {
    return { reason: "dependent-site" };
  }
}

/** The sites built on these accounts, then this one, then those again, stopping at the first refusal. */
async function postEvery(href: string, dependentHrefs: readonly string[]): Promise<ScreenAnswer> {
  for (const dependent of dependentHrefs) {
    const answer = await postDependent(dependent);
    if (answer) return answer;
  }
  const answer = await post(href);
  if (answer) return answer;
  for (const dependent of dependentHrefs) {
    const again = await postDependent(dependent);
    if (again) return again;
  }
  return null;
}

/**
 * For testers on a development deployment only (the site shows it there alone, and its route refuses anywhere
 * else): Reset Test Data asks first, then posts to `href`, which deletes every account and everything made since and
 * puts the seed back (`resetAccountSystem`, then the site's preparation), with a loader on the button; once done,
 * everyone is signed out and this browser goes to sign in. The sites built on these accounts (`dependentHrefs`, their
 * reset routes on the same branch) are reset before and after it, as `sharadox test-data-reset` does.
 *
 * @example
 * <TestDataResetCard
 *   locale="en"
 *   href="/api/test-data/reset"
 *   dependentHrefs={["https://development.application.luispiresdecor.com/api/test-data/reset"]}
 *   signInHref="/en/authentication"
 * />
 */
export function TestDataResetCard({ locale, href, dependentHrefs = [], signInHref }: TestDataResetCardProperties) {
  const router = useRouter();
  const run = useScreenAction(locale);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const words = ACCOUNT_WORDS.testData;

  const reset = async () => {
    setAsking(false);
    setPending(true);
    const done = await run(() => postEvery(href, dependentHrefs), words.done);
    setPending(false);
    if (!done) return;
    router.replace(signInHref);
    router.refresh();
  };

  return (
    <Card
      description={say(words.text, locale)}
      action={
        <Button look="danger" icon="trash" pending={pending} onClick={() => setAsking(true)}>
          {say(words.reset, locale)}
        </Button>
      }
    >
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title={say(words.reset, locale)}
        closeLabel={say(ACCOUNT_WORDS.common.close, locale)}
      >
        <div className={styles.question}>
          <p>{say(words.confirmText, locale)}</p>
          <div className={styles.buttons}>
            <Button look="secondary" onClick={() => setAsking(false)}>
              {say(ACCOUNT_WORDS.common.cancel, locale)}
            </Button>
            <Button look="danger" icon="trash" onClick={() => void reset()}>
              {say(words.confirm, locale)}
            </Button>
          </div>
        </div>
      </Dialog>
    </Card>
  );
}
