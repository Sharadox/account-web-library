"use client";
import { useState } from "react";
import { Select } from "@sharadox/interface-web-library/select";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { punishmentWord } from "@sharadox/account-web-library/punishment-description";
import { useListAdd } from "@sharadox/account-web-library/list-add";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationIssuedPunishmentView } from "@sharadox/account-web-library/application-list/type";
import type { ApplicationIssuedPunishmentListProperties } from "@sharadox/account-web-library/application-issued-punishment-list/type";

/**
 * The Punishments an Application issued, newest first: whom (the Identifier, else the Emails), the Rule broken, the
 * Punishment and until when. Issue Punishment takes the account's Identifier and the Rule; Delete lifts one, asking first
 * (deleted for good). Changes show at once and go back if refused.
 *
 * @example
 * <ApplicationIssuedPunishmentList locale="en" application={{ id, identifier }} words={words} punishments={punishments} rules={rules} issuePunishment={…} liftPunishment={…} />
 */
export function ApplicationIssuedPunishmentList({
  locale,
  application,
  words,
  punishments,
  rules,
  issuePunishment,
  liftPunishment,
  more,
}: ApplicationIssuedPunishmentListProperties) {
  const list = useOptimisticList(punishments, (punishment) => punishment.issuedPunishmentId);
  const [rule, setRule] = useState(rules[0]?.identifier ?? "");
  const run = useScreenAction(locale);
  const listAdd = useListAdd(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  const whom = (punishment: ApplicationIssuedPunishmentView) =>
    `${punishment.identifier === null ? punishment.addresses.join(", ") : `@${punishment.identifier}`} · ${identifierWord(words, punishment.ruleIdentifier, application.identifier)}`;
  return (
    <IdentifierList
      locale={locale}
      more={more}
      addWay={{ action: "issued-punishment", way: "create" }}
      deleteWay={{ action: "issued-punishment", way: "delete" }}
      title={say(text.issuedPunishments, locale)}
      description={say(text.issuedPunishmentsText, locale)}
      addLabel={say(text.issuePunishment, locale)}
      fieldLabel={say(text.whom, locale)}
      extraFields={
        <Select
          label={say(text.brokenRule, locale)}
          value={rule}
          onChange={setRule}
          options={rules.map(({ identifier }) => ({
            value: identifier,
            label: identifierWord(words, identifier, application.identifier),
          }))}
        />
      }
      emptyLabel={say(text.noPunishments, locale)}
      items={list.items.map(({ item, pending }) => ({
        id: item.issuedPunishmentId,
        name: whom(item),
        detail: `${punishmentWord(words, item.punishmentIdentifier, locale, application.identifier)} · ${
          item.endsAt === null
            ? say(text.permanent, locale)
            : `${say(text.until, locale)} ${formatAccountTime(item.endsAt, locale)}`
        }`,
        pending,
      }))}
      onAdd={(value) => {
        const identifier = value.replace(/^@/, "");
        const ruleIdentifier = rule;
        return listAdd(
          (send) =>
            list.add(
              {
                issuedPunishmentId: `new-${identifier}-${ruleIdentifier}`,
                ruleIdentifier,
                punishmentIdentifier:
                  rules.find((each) => each.identifier === ruleIdentifier)?.punishments[0]?.identifier ?? "",
                createdAt: new Date().toISOString(),
                endsAt: null,
                identifier,
                addresses: [],
                reviewCount: 0,
              },
              send,
            ),
          () => issuePunishment({ applicationId, ruleIdentifier, identifier }),
          common.added,
        );
      }}
      onDelete={(issuedPunishmentId) =>
        void list.remove(issuedPunishmentId, () =>
          run(() => liftPunishment({ applicationId, issuedPunishmentId }), common.deleted),
        )
      }
      confirmDelete={{ title: say(text.liftTitle, locale), text: say(text.liftText, locale) }}
    />
  );
}
