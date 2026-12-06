"use client";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { isKey } from "@sharadox/account-web-library/key-check";
import { KeyList } from "@sharadox/account-web-library/key-list";
import { keyWord } from "@sharadox/account-web-library/key-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationActionListProperties } from "@sharadox/account-web-library/application-action-list/type";

/**
 * An Application's Actions, each in the Application's words with its key and whether it requires Authentication;
 * Add (a key, checked as it's typed, and "Requires Authentication") and Delete show at once, with a loader, and go
 * back if refused.
 *
 * @example
 * <ApplicationActionList locale="en" application={{ id, key }} words={words} actions={actions} defineAction={…} deleteAction={…} />
 */
export function ApplicationActionList({
  locale,
  application,
  words,
  actions,
  defineAction,
  deleteAction,
}: ApplicationActionListProperties) {
  const list = useOptimisticList(actions, (action) => action.key);
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  return (
    <KeyList
      locale={locale}
      title={say(text.actions, locale)}
      addLabel={say(text.addAction, locale)}
      fieldLabel={say(text.key, locale)}
      fieldTip={say(text.keyTip, locale)}
      validate={(value) => (isKey(value) ? null : explainRefusal({ reason: "key-invalid" }, locale))}
      extraFields={<Checkbox name="requiresAuthentication" label={say(text.requiresAuthentication, locale)} />}
      emptyLabel={say(text.noActions, locale)}
      items={list.items.map(({ item, pending }) => ({
        id: item.key,
        name: keyWord(words, item.key, application.key),
        detail: item.requiresAuthentication ? `${item.key} · ${say(text.requiresAuthentication, locale)}` : item.key,
        pending,
      }))}
      onAdd={(key, form) => {
        const requiresAuthentication = form.get("requiresAuthentication") !== null;
        void list.add({ id: key, key, requiresAuthentication }, () =>
          run(() => defineAction({ applicationId, key, requiresAuthentication }), common.added),
        );
      }}
      onDelete={(key) => void list.remove(key, () => run(() => deleteAction({ applicationId, key }), common.deleted))}
    />
  );
}
