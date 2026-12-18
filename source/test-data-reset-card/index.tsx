"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type { TestDataResetCardProperties } from "@sharadox/account-web-library/test-data-reset-card/type";

/**
 * For testers on a development deployment only (the site shows it there alone, and its action refuses anywhere
 * else): Reset Test Data asks first, then deletes every account and everything made since and puts the seed back
 * (`resetAccountSystem`, then the site's preparation), with a loader on the button; once done, everyone is signed
 * out and this browser goes to sign in.
 *
 * @example
 * <TestDataResetCard locale="en" resetTestData={resetTestData} signInHref="/en/account/authentication" />
 */
export function TestDataResetCard({ locale, resetTestData, signInHref }: TestDataResetCardProperties) {
  const router = useRouter();
  const run = useScreenAction(locale);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const words = ACCOUNT_WORDS.testData;

  const reset = async () => {
    setAsking(false);
    setPending(true);
    const done = await run(resetTestData, words.done);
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
