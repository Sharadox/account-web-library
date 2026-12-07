"use client";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { RoleActionList } from "@sharadox/account-web-library/role-action-list";
import { RoleMemberList } from "@sharadox/account-web-library/role-member-list";
import { INDEX_ROLE } from "@sharadox/account-web-library/role";
import { isDefinedIdentifier } from "@sharadox/account-web-library/defined-identifier-check";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationRoleListProperties } from "@sharadox/account-web-library/application-role-list/type";

/**
 * An Application's Roles, each in its own card in the Application's words, with what it permits and prohibits (a
 * choice per way of each Action) and the accounts given it by hand. The Index Role is every Account's: it lists no
 * accounts and is never deleted. Adding and deleting a Role show at once, with a loader, and go back if refused.
 *
 * @example
 * <ApplicationRoleList locale="en" application={{ id, identifier }} words={words} roles={roles} actions={actions} {...roleActions} />
 */
export function ApplicationRoleList({
  locale,
  application,
  words,
  roles,
  actions,
  createRole,
  deleteRole,
  setRoleAction,
  deleteRoleAction,
  addAccountRole,
  removeAccountRole,
  readRoleMemberPage,
  more,
}: ApplicationRoleListProperties) {
  const list = useOptimisticList(roles, (role) => role.identifier);
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  const part = { locale, application, words };
  return (
    <IdentifierList
      locale={locale}
      more={more}
      addWay={{ action: "role", way: "create" }}
      deleteWay={{ action: "role", way: "delete" }}
      title={say(text.roles, locale)}
      addLabel={say(text.addRole, locale)}
      fieldLabel={say(text.identifier, locale)}
      fieldTip={say(text.identifierTip, locale)}
      validate={(value) =>
        !isDefinedIdentifier(value)
          ? explainRefusal({ reason: "defined-identifier-invalid" }, locale)
          : [INDEX_ROLE, ...list.items.map(({ item }) => item.identifier)].some(
                (taken) => taken.toLowerCase() === value.toLowerCase(),
              )
            ? explainRefusal({ reason: "defined-identifier-taken" }, locale)
            : null
      }
      emptyLabel={say(text.noRoles, locale)}
      items={list.items.map(({ item, pending }) => {
        const index = item.identifier === INDEX_ROLE;
        const name = identifierWord(words, item.identifier, application.identifier);
        return {
          id: item.identifier,
          name,
          detail: index ? say(text.index, locale) : name === item.identifier ? undefined : item.identifier,
          pending,
          locked: index,
          children: !pending && (
            <>
              <RoleActionList
                {...part}
                roleIdentifier={item.identifier}
                actions={actions}
                links={item.actions}
                setRoleAction={setRoleAction}
                deleteRoleAction={deleteRoleAction}
              />
              {!index && (
                <RoleMemberList
                  {...part}
                  roleIdentifier={item.identifier}
                  members={item.members}
                  readRoleMemberPage={readRoleMemberPage}
                  addAccountRole={addAccountRole}
                  removeAccountRole={removeAccountRole}
                />
              )}
            </>
          ),
        };
      })}
      onAdd={(identifier) =>
        void list.add({ id: identifier, identifier, actions: [], members: { items: [], nextCursor: null } }, () =>
          run(() => createRole({ applicationId, identifier }), common.added),
        )
      }
      onDelete={(identifier) =>
        void list.remove(identifier, () => run(() => deleteRole({ applicationId, identifier }), common.deleted))
      }
    />
  );
}
