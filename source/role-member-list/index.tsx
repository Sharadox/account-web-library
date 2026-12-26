"use client";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { checkIdentifier, identifierKey } from "@sharadox/account-web-library/identifier";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { usePagedList } from "@sharadox/account-web-library/paged-list";
import { useListAdd } from "@sharadox/account-web-library/list-add";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { RoleMemberListProperties } from "@sharadox/account-web-library/role-member-list/type";

/** An Identifier as typed, without a leading `@`. */
const bare = (value: string) => value.replace(/^@/, "");

/**
 * The accounts given a Role by hand, each by Name and Identifier: Give to an Account takes an Identifier (checked as
 * it's typed) and shows it at once; the Role can be taken away once the page knows its account. Changes go back if
 * refused.
 *
 * @example
 * <RoleMemberList locale="en" application={{ id, identifier }} words={words} roleIdentifier="staff" members={role.members} addAccountRole={…} removeAccountRole={…} />
 */
export function RoleMemberList({
  locale,
  application,
  roleIdentifier,
  members,
  addAccountRole,
  removeAccountRole,
  readRoleMemberPage,
}: RoleMemberListProperties) {
  const paged = usePagedList(
    members,
    readRoleMemberPage && ((cursor) => readRoleMemberPage({ applicationId: application.id, roleIdentifier, cursor })),
    (member) => identifierKey(member.identifier),
  );
  const list = useOptimisticList(paged.items!, (member) => identifierKey(member.identifier));
  const run = useScreenAction(locale);
  const listAdd = useListAdd(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  return (
    <IdentifierList
      locale={locale}
      more={paged}
      addWay={{ action: "role-assignment", way: "create" }}
      deleteWay={{ action: "role-assignment", way: "delete" }}
      title={say(text.members, locale)}
      description={say(text.membersText, locale)}
      addLabel={say(text.addMember, locale)}
      fieldLabel={say(text.memberIdentifier, locale)}
      validate={(value) =>
        !checkIdentifier(bare(value)).valid
          ? explainRefusal({ reason: "identifier-invalid" }, locale)
          : // Giving it again would change nothing: said as listed instead of a silent "Added".
            list.items.some(({ item }) => identifierKey(item.identifier) === identifierKey(bare(value)))
            ? explainRefusal({ reason: "listed" }, locale)
            : null
      }
      emptyLabel={say(text.noMembers, locale)}
      items={list.items.map(({ item, pending }) => ({
        id: identifierKey(item.identifier),
        name: item.name ?? `@${item.identifier}`,
        detail: item.name === undefined ? undefined : `@${item.identifier}`,
        pending,
        locked: item.accountId === undefined,
      }))}
      onAdd={(value) => {
        const identifier = bare(value);
        return listAdd(
          (send) => list.add({ identifier }, send),
          () => addAccountRole({ applicationId, roleIdentifier, identifier }),
          common.added,
        );
      }}
      onDelete={(id) => {
        const accountId = list.items.find(({ item }) => identifierKey(item.identifier) === id)!.item.accountId!;
        void list.remove(id, () =>
          run(() => removeAccountRole({ applicationId, roleIdentifier, accountId }), common.removed),
        );
      }}
    />
  );
}
