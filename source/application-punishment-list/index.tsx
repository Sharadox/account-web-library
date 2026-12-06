"use client";
import { useState } from "react";
import { Select } from "@sharadox/interface-web-library/select";
import { formatAccountTime } from "@sharadox/account-web-library/account-time";
import { ACCOUNT_WORDS, say } from "@sharadox/account-web-library/account-words";
import { IdentifierList } from "@sharadox/account-web-library/identifier-list";
import { identifierWord } from "@sharadox/account-web-library/identifier-words";
import { useOptimisticList } from "@sharadox/account-web-library/optimistic-list";
import { useScreenAction } from "@sharadox/account-web-library/screen-action";
import type { ApplicationPunishmentView } from "@sharadox/account-web-library/application-list/type";
import type { ApplicationPunishmentListProperties } from "@sharadox/account-web-library/application-punishment-list/type";

/**
 * The Punishments an Application issued, newest first: whom (the Identifier, else the Emails), the Rule broken, the
 * type and until when. Issue Punishment takes the account's Identifier and the Rule; Delete lifts one, asking first
 * (deleted for good). Changes show at once and go back if refused.
 *
 * @example
 * <ApplicationPunishmentList locale="en" application={{ id, identifier }} words={words} punishments={punishments} rules={rules} issuePunishment={…} liftPunishment={…} />
 */
export function ApplicationPunishmentList({
  locale,
  application,
  words,
  punishments,
  rules,
  issuePunishment,
  liftPunishment,
}: ApplicationPunishmentListProperties) {
  const list = useOptimisticList(punishments, (punishment) => punishment.punishmentId);
  const [rule, setRule] = useState(rules[0]?.identifier ?? "");
  const run = useScreenAction(locale);
  const text = ACCOUNT_WORDS.applications;
  const common = ACCOUNT_WORDS.common;
  const applicationId = application.id;
  const whom = (punishment: ApplicationPunishmentView) =>
    `${punishment.identifier === null ? punishment.addresses.join(", ") : `@${punishment.identifier}`} · ${identifierWord(words, punishment.ruleIdentifier, application.identifier)}`;
  const type = (identifier: string) =>
    say(
      ACCOUNT_WORDS.punishmentType[identifier as keyof typeof ACCOUNT_WORDS.punishmentType] ?? {
        en: identifier,
        pt: identifier,
      },
      locale,
    );
  return (
    <IdentifierList
      locale={locale}
      title={say(text.punishments, locale)}
      description={say(text.punishmentsText, locale)}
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
        id: item.punishmentId,
        name: whom(item),
        detail: `${type(item.type)} · ${
          item.endsAt === null
            ? say(text.permanent, locale)
            : `${say(text.until, locale)} ${formatAccountTime(item.endsAt, locale)}`
        }`,
        pending,
      }))}
      onAdd={(value) => {
        const identifier = value.replace(/^@/, "");
        const ruleIdentifier = rule;
        void list.add(
          {
            punishmentId: `new-${identifier}-${ruleIdentifier}`,
            ruleIdentifier,
            type: "ban",
            createdAt: new Date().toISOString(),
            endsAt: null,
            identifier,
            addresses: [],
            reviewCount: 0,
          },
          () => run(() => issuePunishment({ applicationId, ruleIdentifier, identifier }), common.added),
        );
      }}
      onDelete={(punishmentId) =>
        void list.remove(punishmentId, () => run(() => liftPunishment({ applicationId, punishmentId }), common.deleted))
      }
      confirmDeletion={{ title: say(text.liftTitle, locale), text: say(text.liftText, locale) }}
    />
  );
}
