"use client";
import { useState } from "react";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { Select } from "@sharadox/interface-web-library/select";
import { useWayRefusal } from "@sharadox/account-web-library/way-refusal";
import { WayTip } from "@sharadox/account-web-library/way-tip";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import type { Effect } from "@sharadox/account-web-library/role/type";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { Way } from "@sharadox/account-web-library/way/type";
import styles from "./index.module.scss";
import type { RoleActionListProperties } from "@sharadox/account-web-library/role-action-list/type";

/** What a way of an Action is to the Role: a Permission, a Prohibition, or neither (`none`). */
type Choice = Effect | "none";

/**
 * What a Role does with each way of each of the Application's Actions: a choice each (Permission, Prohibition or
 * neither), in the Application's words. A Prohibition beats a Permission another of the account's Roles gives. A
 * change shows at once with a loader, and goes back if refused.
 *
 * @example
 * <RoleActionList locale="en" application={{ id, identifier }} words={words} roleIdentifier="staff" actions={actions} links={role.actions} setRoleAction={…} deleteRoleAction={…} />
 */
export function RoleActionList({
  locale,
  application,
  words,
  roleIdentifier,
  actions,
  links,
  setRoleAction,
  deleteRoleAction,
}: RoleActionListProperties) {
  const [changes, setChanges] = useState<ReadonlyMap<string, { choice: Choice; pending: boolean }>>(new Map());
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const options = [
    { value: "none", label: say(text.noEffect, locale) },
    { value: "permission", label: say(ACCOUNT_WORDS.effect.permission, locale) },
    { value: "prohibition", label: say(ACCOUNT_WORDS.effect.prohibition, locale) },
  ];

  const choose = async (actionIdentifier: string, way: Way, choice: Choice) => {
    const key = `${actionIdentifier}:${way}`;
    setChanges((map) => new Map(map).set(key, { choice, pending: true }));
    const input = { applicationId: application.id, roleIdentifier, actionIdentifier, way };
    const done = await run(
      () => (choice === "none" ? deleteRoleAction(input) : setRoleAction({ ...input, effect: choice })),
      ACCOUNT_WORDS.common.saved,
    );
    setChanges((map) => {
      const next = new Map(map);
      if (done) next.set(key, { choice, pending: false });
      else next.delete(key);
      return next;
    });
  };

  // Linking a way (as a Permission or a Prohibition) or taking a link away: role-action:write decides.
  const refused = useWayRefusal({ action: "role-action", way: "write" });
  return (
    <fieldset className={styles.actions}>
      <legend className={styles.legend}>{say(text.grantedActions, locale)}</legend>
      {actions.length === 0 ? (
        <p className={styles.empty}>{say(text.noActions, locale)}</p>
      ) : (
        <div className={styles.choices}>
          {actions.flatMap((action) =>
            action.ways.map(({ way }) => {
              const key = `${action.identifier}:${way}`;
              const change = changes.get(key);
              const linked = links.find(
                (link) => link.actionIdentifier === action.identifier && link.way === way,
              )?.effect;
              return (
                <span key={key} className={styles.choice}>
                  <WayTip refusal={refused.refusal}>
                    <Select
                      label={`${identifierWord(words, action.identifier, application.identifier)} · ${say(ACCOUNT_WORDS.way[way], locale)}`}
                      options={options}
                      value={change?.choice ?? linked ?? "none"}
                      disabled={change?.pending || refused.disabled}
                      onChange={(value) => void choose(action.identifier, way, value as Choice)}
                    />
                  </WayTip>
                  {change?.pending && <PendingMark label={say(ACCOUNT_WORDS.common.saving, locale)} />}
                </span>
              );
            }),
          )}
        </div>
      )}
    </fieldset>
  );
}
