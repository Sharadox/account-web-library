"use client";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { AuthorizationGroupActionList } from "@sharadox/account-web-library/authorization-group-action-list";
import { AuthorizationGroupMemberList } from "@sharadox/account-web-library/authorization-group-member-list";
import { INDEX_AUTHORIZATION_GROUP } from "@sharadox/account-web-library/authorization-group";
import { isKey } from "@sharadox/account-web-library/key-check";
import { KeyList } from "@sharadox/account-web-library/key-list";
import { keyWord } from "@sharadox/account-web-library/key-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationAuthorizationGroupListProperties } from "@sharadox/account-web-library/application-authorization-group-list/type";

/**
 * An Application's Authorization Groups, each in its own card in the Application's words, with the Actions it grants
 * (checkboxes) and its members. The Index Authorization Group holds every Account: it lists no members and is never
 * deleted. Adding and deleting a group show at once, with a loader, and go back if refused.
 *
 * @example
 * <ApplicationAuthorizationGroupList locale="en" application={{ id, key }} words={words} authorizationGroups={groups} actions={actions} {...groupActions} />
 */
export function ApplicationAuthorizationGroupList({
  locale,
  application,
  words,
  authorizationGroups,
  actions,
  createAuthorizationGroup,
  deleteAuthorizationGroup,
  grantAction,
  revokeAction,
  addMember,
  removeMember,
}: ApplicationAuthorizationGroupListProperties) {
  const list = useOptimisticList(authorizationGroups, (group) => group.key);
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  const part = { locale, application, words };
  return (
    <KeyList
      locale={locale}
      title={say(text.authorizationGroups, locale)}
      addLabel={say(text.addAuthorizationGroup, locale)}
      fieldLabel={say(text.key, locale)}
      fieldTip={say(text.keyTip, locale)}
      validate={(value) =>
        !isKey(value)
          ? explainRefusal({ reason: "key-invalid" }, locale)
          : value === INDEX_AUTHORIZATION_GROUP
            ? explainRefusal({ reason: "key-taken" }, locale)
            : null
      }
      emptyLabel={say(text.noAuthorizationGroups, locale)}
      items={list.items.map(({ item, pending }) => {
        const index = item.key === INDEX_AUTHORIZATION_GROUP;
        const name = keyWord(words, item.key, application.key);
        return {
          id: item.key,
          name,
          detail: index ? say(text.index, locale) : name === item.key ? undefined : item.key,
          pending,
          locked: index,
          children: !pending && (
            <>
              <AuthorizationGroupActionList
                {...part}
                groupKey={item.key}
                actions={actions}
                grantedActionKeys={item.actionKeys}
                grantAction={grantAction}
                revokeAction={revokeAction}
              />
              {!index && (
                <AuthorizationGroupMemberList
                  {...part}
                  groupKey={item.key}
                  members={item.members}
                  addMember={addMember}
                  removeMember={removeMember}
                />
              )}
            </>
          ),
        };
      })}
      onAdd={(key) =>
        void list.add({ id: key, key, actionKeys: [], members: [] }, () =>
          run(() => createAuthorizationGroup({ applicationId, key }), common.added),
        )
      }
      onDelete={(key) =>
        void list.remove(key, () => run(() => deleteAuthorizationGroup({ applicationId, key }), common.deleted))
      }
    />
  );
}
