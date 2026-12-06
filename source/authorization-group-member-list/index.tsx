"use client";
import { ACCOUNT_WORDS, explainRefusal, say } from "@sharadox/account-web-library/account-words";
import { checkIdentifier, identifierKey } from "@sharadox/account-web-library/identifier";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { AuthorizationGroupMemberListProperties } from "@sharadox/account-web-library/authorization-group-member-list/type";

/** An Identifier as typed, without a leading `@`. */
const bare = (value: string) => value.replace(/^@/, "");

/**
 * The accounts in an Authorization Group, each by Name and Identifier: Add Member takes an Identifier (checked as
 * it's typed) and shows it at once; a member can be removed once the page knows its account. Changes go back if
 * refused.
 *
 * @example
 * <AuthorizationGroupMemberList locale="en" application={{ id, identifier }} words={words} groupIdentifier="staff" members={group.members} addMember={…} removeMember={…} />
 */
export function AuthorizationGroupMemberList({
  locale,
  application,
  groupIdentifier,
  members,
  addMember,
  removeMember,
}: AuthorizationGroupMemberListProperties) {
  const list = useOptimisticList(members, (member) => identifierKey(member.identifier));
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  return (
    <IdentifierList
      locale={locale}
      title={say(text.members, locale)}
      addLabel={say(text.addMember, locale)}
      fieldLabel={say(text.memberIdentifier, locale)}
      validate={(value) =>
        checkIdentifier(bare(value)).valid ? null : explainRefusal({ reason: "identifier-invalid" }, locale)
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
        void list.add({ identifier }, () =>
          run(() => addMember({ applicationId, groupIdentifier, identifier }), common.added),
        );
      }}
      onDelete={(id) => {
        const accountId = list.items.find(({ item }) => identifierKey(item.identifier) === id)!.item.accountId!;
        void list.remove(id, () =>
          run(() => removeMember({ applicationId, groupIdentifier, accountId }), common.removed),
        );
      }}
    />
  );
}
