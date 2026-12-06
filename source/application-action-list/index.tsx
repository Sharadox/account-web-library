"use client";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationActionListProperties } from "@sharadox/account-web-library/application-action-list/type";

/**
 * An Application's Actions, each in the Application's words with its identifier and whether it requires Authentication;
 * Add (a identifier, checked as it's typed, and "Requires Authentication") and Delete show at once, with a loader, and go
 * back if refused.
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
}: ApplicationActionListProperties) {
  const list = useOptimisticList(actions, (action) => action.identifier);
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  return (
    <IdentifierList
      locale={locale}
      title={say(text.actions, locale)}
      addLabel={say(text.addAction, locale)}
      fieldLabel={say(text.identifier, locale)}
      fieldTip={say(text.identifierTip, locale)}
      validate={(value) =>
        isDefinedIdentifier(value) ? null : explainRefusal({ reason: "defined-identifier-invalid" }, locale)
      }
      extraFields={<Checkbox name="requiresAuthentication" label={say(text.requiresAuthentication, locale)} />}
      emptyLabel={say(text.noActions, locale)}
      items={list.items.map(({ item, pending }) => ({
        id: item.identifier,
        name: identifierWord(words, item.identifier, application.identifier),
        detail: item.requiresAuthentication
          ? `${item.identifier} · ${say(text.requiresAuthentication, locale)}`
          : item.identifier,
        pending,
      }))}
      onAdd={(identifier, form) => {
        const requiresAuthentication = form.get("requiresAuthentication") !== null;
        void list.add({ id: identifier, identifier, requiresAuthentication }, () =>
          run(() => defineAction({ applicationId, identifier, requiresAuthentication }), common.added),
        );
      }}
      onDelete={(identifier) =>
        void list.remove(identifier, () => run(() => deleteAction({ applicationId, identifier }), common.deleted))
      }
    />
  );
}
