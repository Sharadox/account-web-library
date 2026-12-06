"use client";
import { useState } from "react";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { keyWord } from "@sharadox/account-web-library/key-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type { AuthorizationGroupActionListProperties } from "@sharadox/account-web-library/authorization-group-action-list/type";

/**
 * Which of the Application's Actions an Authorization Group grants: a checkbox each, in the Application's words. A
 * change shows at once with a loader, and goes back if refused.
 *
 * @example
 * <AuthorizationGroupActionList locale="en" application={{ id, key }} words={words} groupKey="staff" actions={actions} grantedActionKeys={group.actionKeys} grantAction={…} revokeAction={…} />
 */
export function AuthorizationGroupActionList({
  locale,
  application,
  words,
  groupKey,
  actions,
  grantedActionKeys,
  grantAction,
  revokeAction,
}: AuthorizationGroupActionListProperties) {
  const [changes, setChanges] = useState<ReadonlyMap<string, { granted: boolean; pending: boolean }>>(new Map());
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;

  const toggle = async (actionKey: string, granted: boolean) => {
    setChanges((map) => new Map(map).set(actionKey, { granted, pending: true }));
    const input = { applicationId: application.id, groupKey, actionKey };
    const done = await run(() => (granted ? grantAction(input) : revokeAction(input)), ACCOUNT_WORDS.common.saved);
    setChanges((map) => {
      const next = new Map(map);
      if (done) next.set(actionKey, { granted, pending: false });
      else next.delete(actionKey);
      return next;
    });
  };

  return (
    <fieldset className={styles.actions}>
      <legend className={styles.legend}>{say(text.grantedActions, locale)}</legend>
      {actions.length === 0 ? (
        <p className={styles.empty}>{say(text.noActions, locale)}</p>
      ) : (
        <div className={styles.choices}>
          {actions.map((action) => {
            const change = changes.get(action.key);
            const granted = change?.granted ?? grantedActionKeys.includes(action.key);
            return (
              <span key={action.key} className={styles.choice}>
                <Checkbox
                  label={keyWord(words, action.key, application.key)}
                  checked={granted}
                  disabled={change?.pending}
                  onChange={(event) => void toggle(action.key, event.target.checked)}
                />
                {change?.pending && <PendingMark label={say(ACCOUNT_WORDS.common.saving, locale)} />}
              </span>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}
