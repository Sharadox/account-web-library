"use client";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useListAdd } from "@sharadox/account-web-library/list-add";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import { WAYS } from "@sharadox/account-web-library/way";
import type { ActionWays } from "@sharadox/account-web-library/action/type";
import styles from "./index.module.scss";
import type { ApplicationActionListProperties } from "@sharadox/account-web-library/application-action-list/type";

/**
 * An Application's Actions, each in the Application's words with its identifier and its ways (create, read, write,
 * delete), each way marked when it requires Authentication; Add (an identifier, checked as it's typed, the ways and
 * which require Authentication; no way chosen: `write`) and Delete show at once, with a loader, and go back if
 * refused.
 *
 * @example
 * <ApplicationActionList locale="en" application={{ id, identifier }} words={words} actions={actions} defineAction={…} deleteAction={…} />
 */
export function ApplicationActionList({
  locale,
  application,
  words,
  actions,
  defineAction,
  deleteAction,
  more,
}: ApplicationActionListProperties) {
  const list = useOptimisticList(actions, (action) => action.identifier);
  const run = useScreenAction(locale);
  const listAdd = useListAdd(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  return (
    <IdentifierList
      locale={locale}
      more={more}
      addWay={{ action: "action", way: "write" }}
      deleteWay={{ action: "action", way: "delete" }}
      title={say(text.actions, locale)}
      description={say(text.actionsText, locale)}
      addLabel={say(text.addAction, locale)}
      fieldLabel={say(text.identifier, locale)}
      fieldTip={say(text.identifierTip, locale)}
      validate={(value) =>
        !isDefinedIdentifier(value)
          ? explainRefusal({ reason: "defined-identifier-invalid" }, locale)
          : // Defining one already listed would change it: refused here, as the identifier is taken.
            list.items.some(({ item }) => item.identifier.toLowerCase() === value.toLowerCase())
            ? explainRefusal({ reason: "defined-identifier-taken" }, locale)
            : null
      }
      extraFields={
        <fieldset className={styles.ways}>
          <legend className={styles.legend}>{say(text.ways, locale)}</legend>
          {WAYS.map((way) => (
            <span key={way} className={styles.way}>
              <Checkbox name={way} label={say(ACCOUNT_WORDS.way[way], locale)} />
              <Checkbox
                name={`${way}-authentication`}
                label={`${say(ACCOUNT_WORDS.way[way], locale)} · ${say(text.requiresAuthentication, locale)}`}
              />
            </span>
          ))}
        </fieldset>
      }
      emptyLabel={say(text.noActions, locale)}
      items={list.items.map(({ item, pending }) => ({
        id: item.identifier,
        name: identifierWord(words, item.identifier, application.identifier),
        detail: `${item.identifier} · ${item.ways
          .map(({ way, requiresAuthentication }) =>
            requiresAuthentication
              ? `${say(ACCOUNT_WORDS.way[way], locale)} (${say(text.requiresAuthentication, locale)})`
              : say(ACCOUNT_WORDS.way[way], locale),
          )
          .join(", ")}`,
        pending,
      }))}
      onAdd={(identifier, form) => {
        const chosen = WAYS.filter((way) => form.get(way) !== null);
        const ways = (chosen.length > 0 ? chosen : (["write"] as const)).map((way) => ({
          way,
          requiresAuthentication: form.get(`${way}-authentication`) !== null,
        }));
        const settings: ActionWays = Object.fromEntries(
          ways.map(({ way, requiresAuthentication }) => [way, { requiresAuthentication }]),
        );
        return listAdd(
          (send) => list.add({ id: identifier, identifier, ways }, send),
          () => defineAction({ applicationId, identifier, ways: settings }),
          common.added,
        );
      }}
      onDelete={(identifier) =>
        void list.remove(identifier, () => run(() => deleteAction({ applicationId, identifier }), common.deleted))
      }
    />
  );
}
