"use client";
import { useState } from "react";
import { CopyButton } from "@sharadox/interface-web-library/copy-button";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { WayButton } from "@sharadox/account-web-library/way-button";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type { ApplicationSecretCardProperties } from "@sharadox/account-web-library/application-secret-card/type";

/**
 * An Application's Secret, for its token requests (without one, PKCE alone): whether it has one, Create Secret (a new
 * one, shown once with a copy button, replacing any before it) and Remove Secret (at once, with a loader, back if
 * refused).
 *
 * @example
 * <ApplicationSecretCard locale="en" application={{ id, key }} words={words} hasSecret={false} createSecret={…} removeSecret={…} />
 */
export function ApplicationSecretCard({
  locale,
  application,
  hasSecret,
  createSecret,
  removeSecret,
}: ApplicationSecretCardProperties) {
  const [has, setHas] = useState<boolean | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState(false);
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const shown = !removing && (has ?? hasSecret);

  const create = async () => {
    setCreating(true);
    await run(async () => {
      const answer = await createSecret(application.id);
      if (!("secret" in answer)) return answer;
      setSecret(answer.secret);
      setHas(true);
      return null;
    }, text.secretCreated);
    setCreating(false);
  };
  const remove = async () => {
    setRemoving(true);
    setSecret(null);
    if (await run(() => removeSecret(application.id), common.removed)) setHas(false);
    setRemoving(false);
  };

  return (
    <div className={styles.secret}>
      <div className={styles.row}>
        <div className={styles.text}>
          <h3 className={styles.title}>{say(text.secret, locale)}</h3>
          <p className={styles.state}>
            {say(shown ? text.hasSecret : text.noSecret, locale)}
            {removing && <PendingMark label={say(common.removing, locale)} />}
          </p>
        </div>
        <div className={styles.buttons}>
          <WayButton
            way={{ action: "application-secret", way: "create" }}
            look="secondary"
            icon="key"
            pending={creating}
            onClick={() => void create()}
          >
            {say(text.createSecret, locale)}
          </WayButton>
          {shown && (
            <WayButton
              way={{ action: "application-secret", way: "delete" }}
              look="plain"
              icon="trash"
              onClick={() => void remove()}
            >
              {say(text.removeSecret, locale)}
            </WayButton>
          )}
        </div>
      </div>
      {secret && (
        <div className={styles.once}>
          <code className={styles.value}>{secret}</code>
          <CopyButton value={secret} label={say(common.copy, locale)} copiedLabel={say(common.copied, locale)} />
          <p className={styles.state}>{say(text.secretOnce, locale)}</p>
        </div>
      )}
    </div>
  );
}
