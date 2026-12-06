"use client";
import { useState } from "react";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import styles from "./index.module.scss";
import type { AuthorizationGroupActionListProperties } from "@sharadox/account-web-library/authorization-group-action-list/type";

/**
 * Which of the Application's Actions an Authorization Group grants: a checkbox each, in the Application's words. A
 * change shows at once with a loader, and goes back if refused.
 *
 * @example
 * <AuthorizationGroupActionList locale="en" application={{ id, identifier }} words={words} groupIdentifier="staff" actions={actions} grantedActionKeys={group.actionIdentifiers} grantAction={…} revokeAction={…} />
 */
export function AuthorizationGroupActionList({
  locale,
  application,
  words,
  groupIdentifier,
  actions,
  grantedActionKeys,
  grantAction,
  revokeAction,
}: AuthorizationGroupActionListProperties) {
  const [changes, setChanges] = useState<ReadonlyMap<string, { granted: boolean; pending: boolean }>>(new Map());
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;

  const toggle = async (actionIdentifier: string, granted: boolean) => {
    setChanges((map) => new Map(map).set(actionIdentifier, { granted, pending: true }));
    const input = { applicationId: application.id, groupIdentifier, actionIdentifier };
    const done = await run(() => (granted ? grantAction(input) : revokeAction(input)), ACCOUNT_WORDS.common.saved);
    setChanges((map) => {
      const next = new Map(map);
      if (done) next.set(actionIdentifier, { granted, pending: false });
      else next.delete(actionIdentifier);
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
            const change = changes.get(action.identifier);
            const granted = change?.granted ?? grantedActionKeys.includes(action.identifier);
            return (
              <span key={action.identifier} className={styles.choice}>
                <Checkbox
                  label={identifierWord(words, action.identifier, application.identifier)}
                  checked={granted}
                  disabled={change?.pending}
                  onChange={(event) => void toggle(action.identifier, event.target.checked)}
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
