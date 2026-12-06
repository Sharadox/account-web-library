"use client";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { AuthorizationGroupActionList } from "@sharadox/account-web-library/authorization-group-action-list";
import { AuthorizationGroupMemberList } from "@sharadox/account-web-library/authorization-group-member-list";
import { INDEX_AUTHORIZATION_GROUP } from "@sharadox/account-web-library/authorization-group";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationAuthorizationGroupListProperties } from "@sharadox/account-web-library/application-authorization-group-list/type";

/**
 * An Application's Authorization Groups, each in its own card in the Application's words, with the Actions it grants
 * (checkboxes) and its members. The Index Authorization Group holds every Account: it lists no members and is never
 * deleted. Adding and deleting a group show at once, with a loader, and go back if refused.
 *
 * @example
 * <ApplicationAuthorizationGroupList locale="en" application={{ id, identifier }} words={words} authorizationGroups={groups} actions={actions} {...groupActions} />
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
  const list = useOptimisticList(authorizationGroups, (group) => group.identifier);
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  const part = { locale, application, words };
  return (
    <IdentifierList
      locale={locale}
      title={say(text.authorizationGroups, locale)}
      addLabel={say(text.addAuthorizationGroup, locale)}
      fieldLabel={say(text.identifier, locale)}
      fieldTip={say(text.identifierTip, locale)}
      validate={(value) =>
        !isDefinedIdentifier(value)
          ? explainRefusal({ reason: "defined-identifier-invalid" }, locale)
          : [INDEX_AUTHORIZATION_GROUP, ...list.items.map(({ item }) => item.identifier)].some(
                (taken) => taken.toLowerCase() === value.toLowerCase(),
              )
            ? explainRefusal({ reason: "defined-identifier-taken" }, locale)
            : null
      }
      emptyLabel={say(text.noAuthorizationGroups, locale)}
      items={list.items.map(({ item, pending }) => {
        const index = item.identifier === INDEX_AUTHORIZATION_GROUP;
        const name = identifierWord(words, item.identifier, application.identifier);
        return {
          id: item.identifier,
          name,
          detail: index ? say(text.index, locale) : name === item.identifier ? undefined : item.identifier,
          pending,
          locked: index,
          children: !pending && (
            <>
              <AuthorizationGroupActionList
                {...part}
                groupIdentifier={item.identifier}
                actions={actions}
                grantedActionKeys={item.actionIdentifiers}
                grantAction={grantAction}
                revokeAction={revokeAction}
              />
              {!index && (
                <AuthorizationGroupMemberList
                  {...part}
                  groupIdentifier={item.identifier}
                  members={item.members}
                  addMember={addMember}
                  removeMember={removeMember}
                />
              )}
            </>
          ),
        };
      })}
      onAdd={(identifier) =>
        void list.add({ id: identifier, identifier, actionIdentifiers: [], members: [] }, () =>
          run(() => createAuthorizationGroup({ applicationId, identifier }), common.added),
        )
      }
      onDelete={(identifier) =>
        void list.remove(identifier, () =>
          run(() => deleteAuthorizationGroup({ applicationId, identifier }), common.deleted),
        )
      }
    />
  );
}
